import { auth } from "@clerk/nextjs/server";
import { writeFile, unlink } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { Transloadit } from "transloadit";

const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50MB for Transloadit uploads

export async function POST(request: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const key = process.env.TRANSLOADIT_KEY;
    const secret = process.env.TRANSLOADIT_SECRET;
    if (!key?.trim() || !secret?.trim()) {
      return Response.json(
        { error: "Transloadit not configured (TRANSLOADIT_KEY/SECRET)" },
        { status: 503 },
      );
    }

    const formData = await request.formData();
    const file = formData.get("file") ?? formData.get("image");
    if (!file || !(file instanceof File)) {
      return Response.json({ error: "Missing file" }, { status: 400 });
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return Response.json(
        { error: `File too large (max ${MAX_FILE_SIZE_BYTES / 1024 / 1024}MB)` },
        { status: 400 },
      );
    }

    const tmpPath = join(tmpdir(), `weavy-upload-${Date.now()}-${file.name}`);
    const buffer = Buffer.from(await file.arrayBuffer());
    await writeFile(tmpPath, buffer);

    try {
      const transloadit = new Transloadit({
        authKey: key,
        authSecret: secret,
      });

      const status = await transloadit.createAssembly({
        files: { file1: tmpPath },
        params: {
          steps: {
            store: {
              use: ":original",
              robot: "/image/resize",
              result: true,
              width: 4096,
              height: 4096,
            },
          },
        },
        waitForCompletion: true,
      });

      if (!status.results?.store?.length) {
        return Response.json(
          { error: "Transloadit did not return an image URL" },
          { status: 502 },
        );
      }

      const url = (status.results.store[0] as { ssl_url?: string }).ssl_url;
      if (!url) {
        return Response.json(
          { error: "Transloadit result missing ssl_url" },
          { status: 502 },
        );
      }

      return Response.json({ url });
    } finally {
      await unlink(tmpPath).catch(() => {});
    }
  } catch (err) {
    console.error("Upload image API error:", err);
    return Response.json(
      { error: err instanceof Error ? err.message : "Upload failed" },
      { status: 500 },
    );
  }
}
