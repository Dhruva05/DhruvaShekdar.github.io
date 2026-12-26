import Link from "next/link";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { profile, projects } from "@/content/portfolio";
import { assetPath } from "@/lib/paths";

const links = projects.filter((project) => project.caseStudyHref).map((project) => ({
  name: project.title,
  href: project.caseStudyHref!,
}));

export function Navigation() {
  const resume = profile.links.find((link) => link.label === "Resume");

  return (
    <header className="site-header">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <nav className="site-nav" aria-label="Primary navigation">
        <a href={assetPath("/")} className="site-wordmark">
          Dhruva Shekdar
        </a>
        <div className="site-nav__links">
          {links.map((link) => (
            <Link key={link.name} href={link.href} className="site-nav__link">
              {link.name}
            </Link>
          ))}
        </div>
        <div className="site-nav__actions">
          <Link
            href="https://github.com/Dhruva05"
            target="_blank"
            rel="noreferrer"
            className="site-nav__utility"
          >
            GitHub
          </Link>
          <ThemeToggle />
          {resume ? (
            <Link
              href={resume.href}
              target="_blank"
              rel="noreferrer"
              className="button button--compact"
            >
              Resume
            </Link>
          ) : null}
        </div>
      </nav>
    </header>
  );
}
