"use client";

import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  type Connection,
  type EdgeTypes,
  type NodeTypes,
} from "@xyflow/react";
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  startWorkflowRun,
  type WorkflowRunListItem,
} from "@/app/(app)/workflows/[workflowId]/actions";
import { AnimatedEdge } from "@/modules/workflow/components/AnimatedEdge";
import { validateDAG, type DAGValidationResult } from "@/modules/execution";
import {
  CropImageNode,
  ExtractFrameNode,
  LLMNode,
  TextNode,
  UploadImageNode,
  UploadVideoNode,
} from "@/modules/workflow/components/nodes";
import { NodePalette } from "@/modules/workflow/components/NodePalette";
import { RunHistorySidebar } from "@/modules/workflow/components/RunHistorySidebar";
import { useWorkflowBuilderStore } from "@/modules/workflow/store/useWorkflowBuilderStore";
import {
  getInputPortType,
  getOutputPortType,
  type WorkflowFlowEdge,
  type WorkflowFlowNode,
  type WorkflowNodeType,
} from "@/modules/workflow/types";

function normalizeEdges(edges: WorkflowFlowEdge[]): WorkflowFlowEdge[] {
  return edges.map((e) => ({
    ...e,
    type: e.type ?? "weavy",
  }));
}

function normalizeNodes(nodes: WorkflowFlowNode[]): WorkflowFlowNode[] {
  return nodes.map((n) => ({
    ...n,
    type: (n.type ?? "text") as WorkflowNodeType,
  }));
}

export function WorkflowBuilder(props: {
  workflowId: string;
  workflowName: string;
  initialNodes: WorkflowFlowNode[];
  initialEdges: WorkflowFlowEdge[];
  initialRuns: WorkflowRunListItem[];
}) {
  const { nodes, edges, initialize, onNodesChange, onEdgesChange, onConnect, undo, redo, canUndo, canRedo } =
    useWorkflowBuilderStore();
  const [dagValidation, setDagValidation] = useState<DAGValidationResult | null>(null);
  const [runState, setRunState] = useState<"idle" | "running" | "done" | "error">("idle");
  const [runError, setRunError] = useState<string | null>(null);
  const [runCount, setRunCount] = useState(0);

  const runDagValidation = useCallback(() => {
    setDagValidation(validateDAG(nodes, edges));
  }, [nodes, edges]);

  const runWorkflow = useCallback(async () => {
    const validation = validateDAG(nodes, edges);
    if (!validation.valid) {
      setRunError("Workflow has a cycle. Remove circular connections.");
      setRunState("error");
      return;
    }
    setRunState("running");
    setRunError(null);
    const result = await startWorkflowRun(props.workflowId, nodes, edges);
    if (result.ok) {
      setRunState("done");
      setRunCount((c) => c + 1);
    } else {
      setRunError(result.error);
      setRunState("error");
    }
  }, [nodes, edges, props.workflowId]);

  const isValidConnection = useCallback(
    (edgeOrConnection: Connection | WorkflowFlowEdge): boolean => {
      if ("id" in edgeOrConnection) return true;
      const connection = edgeOrConnection as Connection;
      const { source, sourceHandle, target, targetHandle } = connection;
      if (!source || !target) return false;

      const sourceNode = nodes.find((n) => n.id === source);
      const targetNode = nodes.find((n) => n.id === target);
      if (!sourceNode || !targetNode) return false;

      const sourceType = sourceNode.type as WorkflowNodeType;
      const targetType = targetNode.type as WorkflowNodeType;

      const outPort = getOutputPortType(sourceType, sourceHandle ?? undefined);
      const inPort = getInputPortType(targetType, targetHandle ?? undefined);

      if (outPort == null || inPort == null) return false;
      return outPort === inPort;
    },
    [nodes],
  );

  useEffect(() => {
    initialize({
      nodes: normalizeNodes(props.initialNodes),
      edges: normalizeEdges(props.initialEdges),
    });
  }, [initialize, props.initialEdges, props.initialNodes]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const isMod = e.metaKey || e.ctrlKey;
      if (!isMod) return;

      if (e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      }

      if (e.key.toLowerCase() === "z" && e.shiftKey) {
        e.preventDefault();
        redo();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [redo, undo]);

  const nodeTypes = useMemo(() => {
    const types: NodeTypes = {
      text: TextNode,
      upload_image: UploadImageNode,
      upload_video: UploadVideoNode,
      llm: LLMNode,
      crop_image: CropImageNode,
      extract_frame: ExtractFrameNode,
    };
    return types;
  }, []);

  const edgeTypes = useMemo(() => {
    const types: EdgeTypes = {
      weavy: AnimatedEdge,
    };
    return types;
  }, []);

  return (
    <div className="flex h-[calc(100vh-56px)] w-full">
      <NodePalette />

      <div className="relative flex-1">
        <div className="flex h-14 items-center justify-between border-b border-zinc-200 bg-white/70 px-4 backdrop-blur dark:border-white/10 dark:bg-white/5">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {props.workflowName}
            </div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">Cmd/Ctrl+Z undo • Shift+Cmd/Ctrl+Z redo</div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={runWorkflow}
              disabled={runState === "running"}
              className="rounded-full bg-violet-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-violet-700 disabled:opacity-50 dark:bg-violet-500 dark:hover:bg-violet-600"
            >
              {runState === "running" ? "Running…" : "Run"}
            </button>
            {runState === "done" && (
              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">Run started</span>
            )}
            {runState === "error" && runError && (
              <span className="text-xs font-medium text-amber-600 dark:text-amber-400" title={runError}>
                {runError}
              </span>
            )}
            <button
              type="button"
              onClick={runDagValidation}
              className="rounded-full border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/5"
            >
              Validate DAG
            </button>
            {dagValidation !== null &&
              (dagValidation.valid ? (
                <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  Valid DAG
                </span>
              ) : (
                <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                  Cycle detected — remove circular connections
                </span>
              ))}
            <button
              type="button"
              onClick={undo}
              disabled={!canUndo()}
              className="rounded-full border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 disabled:opacity-40 dark:border-white/10 dark:text-zinc-200"
            >
              Undo
            </button>
            <button
              type="button"
              onClick={redo}
              disabled={!canRedo()}
              className="rounded-full border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 disabled:opacity-40 dark:border-white/10 dark:text-zinc-200"
            >
              Redo
            </button>
          </div>
        </div>

        <div className="absolute inset-x-0 bottom-0 top-14">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            isValidConnection={isValidConnection}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            fitView
            className="bg-zinc-50 dark:bg-black"
          >
            <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="#6b7280" />
            <MiniMap pannable zoomable />
            <Controls />
          </ReactFlow>
        </div>
      </div>

      <RunHistorySidebar
        workflowId={props.workflowId}
        initialRuns={props.initialRuns}
        runCountTrigger={runCount}
      />
    </div>
  );
}

