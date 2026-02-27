import { Preview } from "./Preview";

interface AppPreviewProps {
  url: string;
}

export default function AppPreview({ url }: AppPreviewProps) {
  return (
    <div className="w-full h-full p-4 rounded-[2.25rem] border overflow-hidden">
      {/* <iframe
        id="app-preview"
        title="App Preview"
        src={url}
        className="w-full h-[65vh] lg:h-full px-5 py-5 rounded-2xl"
      /> */}
      {/* <Preview url={url} /> */}
    </div>
  );
}
