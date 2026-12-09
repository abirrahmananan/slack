export const convertImageToWebP = async (file) => {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose a valid image file.");
  }
  if (typeof createImageBitmap !== "function") {
    throw new Error("This browser does not support image conversion.");
  }

  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;

  try {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not prepare the image for conversion.");
    context.drawImage(image, 0, 0);

    const webpBlob = await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error("Could not convert this image to WebP."));
          return;
        }
        resolve(blob);
      }, "image/webp", 0.85);
    });

    if (webpBlob.type !== "image/webp") {
      throw new Error("This browser could not create a WebP image.");
    }

    const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
    return new File([webpBlob], `${baseName}.webp`, {
      type: "image/webp",
      lastModified: file.lastModified,
    });
  } finally {
    image.close();
    canvas.width = 0;
    canvas.height = 0;
  }
};
