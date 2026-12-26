import { Footer } from "@/components/layout/footer";
import { Navigation } from "@/components/layout/navigation";

/**
 * Case-study routes keep the site chrome. The home page deliberately does not,
 * so the navigation and footer live here rather than in the root layout.
 */
export default function ProjectsLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <Navigation />
      {children}
      <Footer />
    </>
  );
}
