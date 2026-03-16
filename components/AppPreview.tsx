import { Preview } from "./Preview";

interface AppPreviewProps {
  url: string;
}

export default function AppPreview({ url }: AppPreviewProps) {
  return (
    <div className="w-full h-full p-4 rounded-[2.25rem] border overflow-hidden">
      {url ? (
        <iframe
          id="app-preview"
          title="App Preview"
          src={url}
          className="w-full h-[65vh] lg:h-full rounded-2xl"
          sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
        />
      ) : (
        <div className="flex items-center justify-center h-full text-text-muted text-sm">
          No app preview available
        </div>
      )}
    </div>
  );
}
