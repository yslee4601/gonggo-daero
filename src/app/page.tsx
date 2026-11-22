import { PostingWorkspace } from "../components/posting-workspace";
import { clovaConfigured } from "@/lib/clova-ocr";

export default function Home() {
  return <PostingWorkspace clovaEnabled={clovaConfigured()} />;
}
