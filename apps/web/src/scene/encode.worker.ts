/** A worker, because reading a picture back from the graphics card holds up the page for up to half a second. */
onmessage = ({ data }: MessageEvent<{ image: ImageBitmap; type: string }>) => {
  const canvas = new OffscreenCanvas(data.image.width, data.image.height)
  canvas.getContext('2d')!.drawImage(data.image, 0, 0)
  const reader = new FileReader()
  reader.onload = () => postMessage(reader.result)
  void canvas.convertToBlob({ type: data.type, quality: 0.85 }).then((blob) => reader.readAsDataURL(blob))
}
