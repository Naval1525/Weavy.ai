"use server";

import { tasks } from "@trigger.dev/sdk/v3";

import { prisma } from "@/lib/db";
import { validateDAG } from "@/modules/execution";
import { requireDbUser } from "@/server/auth";
import { workflowOrchestratorTask } from "../../../../../trigger/workflow";
import type { WorkflowFlowEdge, WorkflowFlowNode } from "@/modules/workflow/types";

export type CreateWorkflowResult =
  | { ok: true; workflowId: string }
  | { ok: false; error: string };

export async function createWorkflow(
  name: string = "Untitled workflow",
): Promise<CreateWorkflowResult> {
  const user = await requireDbUser();
  const workflow = await prisma.workflow.create({
    data: {
      userId: user.id,
      name: name.trim() || "Untitled workflow",
      nodes: [],
      edges: [],
    },
  });
  return { ok: true, workflowId: workflow.id };
}

export type StartRunResult =
  | { ok: true; workflowRunId: string }
  | { ok: false; error: string };

export async function startWorkflowRun(
  workflowId: string,
  nodes: WorkflowFlowNode[],
  edges: WorkflowFlowEdge[],
): Promise<StartRunResult> {
  if (!workflowId?.trim()) {
    return { ok: false, error: "Workflow ID is required" };
  }
  const user = await requireDbUser();
  const workflow = await prisma.workflow.findFirst({
    where: { id: workflowId, userId: user.id },
  });
  if (!workflow) return { ok: false, error: "Workflow not found" };

  const validation = validateDAG(nodes, edges);
  if (!validation.valid) {
    return { ok: false, error: "Workflow has a cycle. Remove circular connections." };
  }

  if (!process.env.TRIGGER_SECRET_KEY?.trim()) {
    return {
      ok: false,
      error:
        "Trigger.dev is not configured. Add TRIGGER_SECRET_KEY to your .env and run the Trigger dev server (npx trigger dev) to execute workflows.",
    };
  }

  await prisma.workflow.update({
    where: { id: workflowId },
    data: { nodes: nodes as unknown as object[], edges: edges as unknown as object[] },
  });

  const run = await prisma.workflowRun.create({
    data: {
      workflowId,
      userId: user.id,
      status: "running",
      scope: "full",
    },
  });

  const nodeRuns = nodes.map((node) => ({
    workflowRunId: run.id,
    nodeId: node.id,
    status: "queued" as const,
    inputs: (node.data?.inputs ?? {}) as object,
    outputs: {},
  }));
  await prisma.nodeRun.createMany({ data: nodeRuns });

  await tasks.trigger<typeof workflowOrchestratorTask>(
    workflowOrchestratorTask.id,
    { workflowRunId: run.id },
  );

  return { ok: true, workflowRunId: run.id };
}

export type WorkflowRunListItem = {
  id: string;
  status: string;
  scope: string;
  startedAt: Date;
  completedAt: Date | null;
  durationMs: number | null;
};

export async function getWorkflowRuns(
  workflowId: string,
): Promise<WorkflowRunListItem[]> {
  const user = await requireDbUser();
  const workflow = await prisma.workflow.findFirst({
    where: { id: workflowId, userId: user.id },
  });
  if (!workflow) return [];

  const runs = await prisma.workflowRun.findMany({
    where: { workflowId },
    orderBy: { startedAt: "desc" },
    take: 50,
    select: {
      id: true,
      status: true,
      scope: true,
      startedAt: true,
      completedAt: true,
      durationMs: true,
    },
  });
  return runs.map((r) => ({
    id: r.id,
    status: r.status,
    scope: r.scope,
    startedAt: r.startedAt,
    completedAt: r.completedAt,
    durationMs: r.durationMs,
  }));
}

export type NodeRunDetail = {
  id: string;
  nodeId: string;
  status: string;
  inputs: Record<string, unknown>;
  outputs: Record<string, unknown>;
  durationMs: number | null;
  error: string | null;
  startedAt: Date;
  completedAt: Date | null;
};

export type WorkflowRunDetail = {
  id: string;
  status: string;
  scope: string;
  startedAt: Date;
  completedAt: Date | null;
  durationMs: number | null;
  nodeRuns: NodeRunDetail[];
};

export async function getWorkflowRunDetails(
  workflowRunId: string,
): Promise<WorkflowRunDetail | null> {
  const user = await requireDbUser();
  const run = await prisma.workflowRun.findFirst({
    where: { id: workflowRunId, userId: user.id },
    include: { nodeRuns: { orderBy: { startedAt: "asc" } } },
  });
  if (!run) return null;
  return {
    id: run.id,
    status: run.status,
    scope: run.scope,
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    durationMs: run.durationMs,
    nodeRuns: run.nodeRuns.map((nr) => ({
      id: nr.id,
      nodeId: nr.nodeId,
      status: nr.status,
      inputs: (nr.inputs as Record<string, unknown>) ?? {},
      outputs: (nr.outputs as Record<string, unknown>) ?? {},
      durationMs: nr.durationMs,
      error: nr.error,
      startedAt: nr.startedAt,
      completedAt: nr.completedAt,
    })),
  };
}
