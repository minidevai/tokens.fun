"use client";

import { Iphone } from "./ui/iphone";
import { Safari } from "./ui/safari";

interface PreviewProps {
  url?: string;
}

export function Preview({ url }: PreviewProps) {
  if (!url) {
    return (
      <div className="h-full flex flex-col text-gray-500 overflow-y-auto no-scrollbar">
        <div className="flex-1 flex items-center justify-center p-4">
          <div className="relative flex flex-col items-center w-full max-w-4xl">
            {/* Device Mockup Container */}
            <div className="relative w-full">
              {/* Safari mockup for empty state */}
              <div className="relative">
                {/* Empty state content positioned to show through Safari's screen area */}
                <div
                  className="absolute z-0 overflow-hidden"
                  style={{
                    left: "0.08%",
                    top: "6.9%",
                    width: "99.75%",
                    height: "93%",
                    borderRadius: "0 0 11px 11px",
                  }}
                >
                  <div className="w-full h-full flex items-center bg-background justify-center">
                    <p className="text-gray-500 text-sm">
                      Preview will appear here when app is available.
                    </p>
                  </div>
                </div>
                {/* Safari frame overlays with transparent screen area (mask applied internally) */}
                <Safari
                  url=""
                  imageSrc="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
                  className="w-full relative pointer-events-none"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col text-gray-500 overflow-y-auto no-scrollbar">
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="relative flex flex-col items-center w-full max-w-4xl">
          {/* Device Mockup Container */}
          <div className="relative w-full">
            {/* Safari mockup for empty state */}
            <div className="relative">
              {/* Empty state content positioned to show through Safari's screen area */}
              <div
                className="absolute z-0 overflow-hidden"
                style={{
                  left: "0.08%",
                  top: "6.9%",
                  width: "99.75%",
                  height: "93%",
                  borderRadius: "0 0 11px 11px",
                }}
              >
                <div className="w-full h-full flex items-center bg-background justify-center">
                  <p className="text-gray-500 text-sm">
                    Preview will appear here when app is available.
                  </p>
                </div>
              </div>
              {/* Safari frame overlays with transparent screen area (mask applied internally) */}
              <Safari
                url={url}
                imageSrc="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
                className="w-full relative pointer-events-none"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
