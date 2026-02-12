import { logger, task } from "@trigger.dev/sdk/v3";

export const cropImageTask = task({
  id: "crop-image",
  run: async (payload: {
    imageUrl: string;
    xPct: number;
    yPct: number;
    widthPct: number;
    heightPct: number;
  }) => {
    logger.info("Crop image (FFmpeg stub)", { imageUrl: payload.imageUrl });
    return {
      imageUrl: payload.imageUrl,
      message: "FFmpeg crop not implemented; returning original URL",
    };
  },
});
