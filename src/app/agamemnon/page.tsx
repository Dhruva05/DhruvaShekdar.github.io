import type { Metadata } from "next";
import { AgamemnonHome } from "@/components/home/agamemnon/agamemnon-home";
import { agamemnonRoute } from "@/content/agamemnon";

export const metadata: Metadata = agamemnonRoute.metadata;

export default function AgamemnonPreviewPage() {
  return <AgamemnonHome />;
}
