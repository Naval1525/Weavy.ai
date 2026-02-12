import { logger, task } from "@trigger.dev/sdk/v3";
import type { Edge, Node } from "@xyflow/react";

import { getPrisma } from "./db";
import { cropImageTask } from "./cropImage";
import { extractFrameTask } from "./extractFrame";
import { llmTask } from "./llm";

function buildDependencyMap(
  nodes: Node[],
  edges: Edge[],
): Map<string, string[]> {
  const nodeIds = new Set(nodes.map((n) => n.id));
  const map = new Map<string, string[]>();
  for (const id of nodeIds) map.set(id, []);
  for (const edge of edges) {
    const { source, target } = edge;
    if (!source || !target || !nodeIds.has(source) || !nodeIds.has(target)) continue;
    const upstream = map.get(target) ?? [];
    if (!upstream.includes(source)) upstream.push(source);
    map.set(target, upstream);
  }
  return map;
}

type NodeData = { label?: string; inputs?: Record<string, unknown>; outputs?: Record<string, unknown> };
type NodeType = "text" | "upload_image" | "upload_video" | "llm" | "crop_image" | "extract_frame";

export const workflowOrchestratorTask = task({
  id: "workflow-orchestrator",
  run: async (payload: { workflowRunId: string }) => {
    const prisma = getPrisma();
    const { workflowRunId } = payload;

    const run = await prisma.workflowRun.findUnique({
      where: { id: workflowRunId },
      include: { workflow: true, nodeRuns: true },
    });
    if (!run) throw new Error(`WorkflowRun not found: ${workflowRunId}`);
    if (run.status !== "running") {
      logger.info("Run already finished", { status: run.status });
      return { status: run.status };
    }

    const nodes = run.workflow.nodes as unknown as Node<NodeData, NodeType>[];
    const edges = run.workflow.edges as unknown as Edge[];
    const dependencyMap = buildDependencyMap(nodes, edges);
    const nodeRunByNodeId = new Map(run.nodeRuns.map((nr) => [nr.nodeId, nr]));

    const completed = new Set<string>();
    let changed = true;
    while (changed) {
      changed = false;
      const ready: string[] = [];
      for (const node of nodes) {
        if (completed.has(node.id)) continue;
        const upstream = dependencyMap.get(node.id) ?? [];
        const allUpstreamDone = upstream.every((id) => completed.has(id));
        if (allUpstreamDone) ready.push(node.id);
      }

      if (ready.length === 0) break;

      await Promise.all(
        ready.map(async (nodeId) => {
          const node = nodes.find((n) => n.id === nodeId);
          if (!node) return;
          const type = (node.type ?? "text") as NodeType;
          const data = (node.data ?? {}) as NodeData;
          const upstream = dependencyMap.get(nodeId) ?? [];
          const resolvedInputs: Record<string, unknown> = { ...data.inputs };
          for (const upId of upstream) {
            const nr = nodeRunByNodeId.get(upId);
            const out = nr?.outputs as Record<string, unknown> | null;
            if (out && typeof out.default !== "undefined") resolvedInputs.default = out.default;
          }

          const nodeRun = run.nodeRuns.find((nr) => nr.nodeId === nodeId);
          if (!nodeRun) return;

          await prisma.nodeRun.update({
            where: { id: nodeRun.id },
            data: { status: "running", inputs: resolvedInputs as object },
          });

          let outputs: Record<string, unknown> = {};
          try {
            if (type === "text" || type === "upload_image" || type === "upload_video") {
              outputs = (data.outputs ?? {}) as Record<string, unknown>;
              if (type === "text" && typeof resolvedInputs.text === "string") {
                outputs.default = resolvedInputs.text;
              }
              if (type === "upload_image" && typeof (data.outputs as Record<string, unknown>)?.imageUrl === "string") {
                outputs.default = (data.outputs as Record<string, unknown>).imageUrl;
              }
              if (type === "upload_video" && typeof (data.outputs as Record<string, unknown>)?.videoUrl === "string") {
                outputs.default = (data.outputs as Record<string, unknown>).videoUrl;
              }
            } else if (type === "llm") {
              const result = await llmTask.triggerAndWait({
                systemPrompt: String(resolvedInputs.system_prompt ?? data.inputs?.system_prompt ?? ""),
                userMessage: String(resolvedInputs.user_message ?? data.inputs?.user_message ?? resolvedInputs.default ?? ""),
                images: Array.isArray(resolvedInputs.images) ? resolvedInputs.images as string[] : undefined,
              });
              outputs = result.ok ? { text: result.output.text, default: result.output.text } : { error: "LLM failed" };
            } else if (type === "crop_image") {
              const result = await cropImageTask.triggerAndWait({
                imageUrl: String(resolvedInputs.image_url ?? resolvedInputs.default ?? ""),
                xPct: Number(resolvedInputs.xPct ?? data.inputs?.xPct ?? 10),
                yPct: Number(resolvedInputs.yPct ?? data.inputs?.yPct ?? 10),
                widthPct: Number(resolvedInputs.widthPct ?? data.inputs?.widthPct ?? 80),
                heightPct: Number(resolvedInputs.heightPct ?? data.inputs?.heightPct ?? 80),
              });
              outputs = result.ok ? { default: result.output.imageUrl, imageUrl: result.output.imageUrl } : { error: "Crop failed" };
            } else if (type === "extract_frame") {
              const result = await extractFrameTask.triggerAndWait({
                videoUrl: String(resolvedInputs.video_url ?? resolvedInputs.default ?? ""),
                timestampSeconds: Number(resolvedInputs.timestampSeconds ?? data.inputs?.timestampSeconds ?? 1),
              });
              outputs = result.ok ? { default: result.output.imageUrl, imageUrl: result.output.imageUrl } : { error: "Extract failed" };
            }
          } catch (err) {
            logger.error("Node run failed", { nodeId, type, error: String(err) });
            await prisma.nodeRun.update({
              where: { id: nodeRun.id },
              data: { status: "failed", error: String(err), completedAt: new Date() },
            });
            completed.add(nodeId);
            changed = true;
            return;
          }

          await prisma.nodeRun.update({
            where: { id: nodeRun.id },
            data: { status: "succeeded", outputs: outputs as object, completedAt: new Date() },
          });
          completed.add(nodeId);
          changed = true;
        }),
      );
    }

    const allNodeRuns = await prisma.nodeRun.findMany({ where: { workflowRunId } });
    const anyFailed = allNodeRuns.some((nr) => nr.status === "failed");
    const allDone = allNodeRuns.every((nr) => nr.status === "succeeded" || nr.status === "failed" || nr.status === "skipped");

    if (allDone) {
      const completedAt = new Date();
      const durationMs = run.startedAt ? Math.round(completedAt.getTime() - run.startedAt.getTime()) : null;
      await prisma.workflowRun.update({
        where: { id: workflowRunId },
        data: {
          status: anyFailed ? "failed" : "succeeded",
          completedAt,
          durationMs,
        },
      });
    }

    return { status: anyFailed ? "failed" : "succeeded", completed: completed.size };
  },
});
