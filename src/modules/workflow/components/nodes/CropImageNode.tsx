"use client";

import { type NodeProps } from "@xyflow/react";
import { useCallback } from "react";

import { BaseNodeWrapper } from "./BaseNodeWrapper";
import { useWorkflowBuilderStore } from "@/modules/workflow/store/useWorkflowBuilderStore";
import type { WorkflowFlowNode, WorkflowNodeData } from "@/modules/workflow/types";

const DEFAULT_X = 10;
const DEFAULT_Y = 10;
const DEFAULT_WIDTH = 80;
const DEFAULT_HEIGHT = 80;

function num(v: unknown): number {
  if (typeof v === "number" && !Number.isNaN(v)) return v;
  if (typeof v === "string") {
    const n = Number.parseFloat(v);
    if (!Number.isNaN(n)) return n;
  }
  return 0;
}

export function CropImageNode(props: NodeProps<WorkflowFlowNode>) {
  const updateNodeData = useWorkflowBuilderStore((s) => s.updateNodeData);
  const data = (props.data ?? {}) as WorkflowNodeData;
  const inputs = data.inputs ?? {};
  const xPct = num(inputs.xPct) || DEFAULT_X;
  const yPct = num(inputs.yPct) || DEFAULT_Y;
  const widthPct = num(inputs.widthPct) || DEFAULT_WIDTH;
  const heightPct = num(inputs.heightPct) || DEFAULT_HEIGHT;

  const update = useCallback(
    (key: string, value: number) => {
      updateNodeData(props.id, {
        inputs: { ...data.inputs, [key]: value },
      });
    },
    [props.id, data.inputs, updateNodeData],
  );

  return (
    <BaseNodeWrapper
      title="Crop Image"
      subtitle="Input: image → Output: cropped image URL (FFmpeg)"
      isRunning={Boolean((data as Record<string, unknown>)?.isRunning)}
    >
      <div className="space-y-2">
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Connect image. Crop region (%):
        </p>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-0.5 text-xs">
            <span className="text-zinc-600 dark:text-zinc-400">X %</span>
            <input
              type="number"
              min={0}
              max={100}
              value={xPct}
              onChange={(e) => update("xPct", e.target.valueAsNumber || 0)}
              className="rounded border border-zinc-200 px-2 py-1 text-sm dark:border-white/10 dark:bg-black/20 dark:text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-xs">
            <span className="text-zinc-600 dark:text-zinc-400">Y %</span>
            <input
              type="number"
              min={0}
              max={100}
              value={yPct}
              onChange={(e) => update("yPct", e.target.valueAsNumber || 0)}
              className="rounded border border-zinc-200 px-2 py-1 text-sm dark:border-white/10 dark:bg-black/20 dark:text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-xs">
            <span className="text-zinc-600 dark:text-zinc-400">Width %</span>
            <input
              type="number"
              min={1}
              max={100}
              value={widthPct}
              onChange={(e) => update("widthPct", e.target.valueAsNumber || 0)}
              className="rounded border border-zinc-200 px-2 py-1 text-sm dark:border-white/10 dark:bg-black/20 dark:text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-xs">
            <span className="text-zinc-600 dark:text-zinc-400">Height %</span>
            <input
              type="number"
              min={1}
              max={100}
              value={heightPct}
              onChange={(e) => update("heightPct", e.target.valueAsNumber || 0)}
              className="rounded border border-zinc-200 px-2 py-1 text-sm dark:border-white/10 dark:bg-black/20 dark:text-zinc-100"
            />
          </label>
        </div>
      </div>
    </BaseNodeWrapper>
  );
}
