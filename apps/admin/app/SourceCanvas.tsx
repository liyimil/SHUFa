import { useRef, useState, type PointerEvent } from "react";
import { type AnnotationBox, pixelBox } from "../lib/source-box";
import type { PrivateSourceView } from "../lib/api";

export function SourceCanvas({
  sourceView,
  annotationBox,
  onBox,
}: {
  sourceView: PrivateSourceView;
  annotationBox: AnnotationBox | null;
  onBox: (box: AnnotationBox) => void;
}) {
  const [annotationZoom, setAnnotationZoom] = useState(1);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const drag = useRef<{ x: number; y: number; id: number } | null>(null);
  function point(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / rect.width,
      y: (event.clientY - rect.top) / rect.height,
      id: event.pointerId,
    };
  }
  function beginAnnotationBox(event: PointerEvent<HTMLDivElement>) {
    if (state !== "ready" || event.button !== 0 || !event.isPrimary) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = point(event);
  }
  function moveAnnotationBox(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return;
    onBox(pixelBox(drag.current, point(event), sourceView));
  }
  function finishAnnotationBox(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id === event.pointerId) drag.current = null;
  }
  return (
    <>
      {state === "error" && (
        <p role="alert">原帖加载失败或尺寸不符，请重新打开预览并核对图档。</p>
      )}
      <label className="annotation-zoom">
        缩放 {Math.round(annotationZoom * 100)}%
        <input
          max="2.5"
          min="0.5"
          onChange={(event) => setAnnotationZoom(Number(event.target.value))}
          step="0.1"
          type="range"
          value={annotationZoom}
        />
      </label>
      <div className="annotation-viewport">
        <div
          className="annotation-canvas"
          style={{
            aspectRatio: `${sourceView.width} / ${sourceView.height}`,
            width: `${Math.min(sourceView.width, 900) * annotationZoom}px`,
          }}
        >
          <img
            alt="待标注原帖"
            referrerPolicy="no-referrer"
            onLoad={({ currentTarget: img }) =>
              setState(
                img.naturalWidth === sourceView.width &&
                  img.naturalHeight === sourceView.height
                  ? "ready"
                  : "error",
              )
            }
            onError={() => setState("error")}
            draggable={false}
            src={sourceView.url}
          />
          <div
            className="annotation-drag-layer"
            onPointerCancel={finishAnnotationBox}
            onPointerDown={beginAnnotationBox}
            onPointerMove={moveAnnotationBox}
            onPointerUp={(event) => {
              moveAnnotationBox(event);
              finishAnnotationBox(event);
            }}
            onLostPointerCapture={finishAnnotationBox}
            role="presentation"
          >
            {annotationBox && (
              <span
                className="annotation-box"
                style={{
                  height: `${(annotationBox.bboxHeight / sourceView.height) * 100}%`,
                  left: `${(annotationBox.bboxX / sourceView.width) * 100}%`,
                  top: `${(annotationBox.bboxY / sourceView.height) * 100}%`,
                  width: `${(annotationBox.bboxWidth / sourceView.width) * 100}%`,
                }}
              />
            )}
          </div>
        </div>
      </div>
    </>
  );
}
