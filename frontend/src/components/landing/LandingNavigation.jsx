import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Menu, Moon, Sun, X } from "lucide-react";
import { Button } from "../ui/button";
import { BrandLogo } from "../BrandLogo";

const NAV_LINKS = [
  { name: "Capabilities", href: "#features" },
  { name: "Process", href: "#how-it-works" },
  { name: "Tracks", href: "#fields" },
  { name: "Demo Report", href: "#demo-report" },
  { name: "Security", href: "#security" },
  { name: "FAQ", href: "#faq" },
];

export function LandingNavigation({ theme, toggleTheme, user }) {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 20);
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <header
      className={`fixed z-50 transition-all duration-500 ${
        isScrolled ? "top-4 left-4 right-4" : "top-0 left-0 right-0"
      }`}
    >
      <nav
        className={`mx-auto transition-all duration-500 ${
          isScrolled || isMobileMenuOpen
            ? "bg-background/85 backdrop-blur-xl border border-foreground/15 rounded-2xl shadow-lg max-w-[1240px]"
            : "bg-transparent max-w-[1400px]"
        }`}
      >
        <div
          className={`flex items-center justify-between transition-all duration-500 px-6 lg:px-8 ${
            isScrolled ? "h-14" : "h-20"
          }`}
        >
          {/* Wordmark Logo */}
          <Link to="/" className="flex items-center group">
            <BrandLogo
              inverted={!(isScrolled || isMobileMenuOpen)}
              qubiqClassName={`transition-all duration-500 ${isScrolled ? "text-xl" : "text-2xl"}`}
              aiClassName={`transition-all duration-500 ${isScrolled ? "text-[11px]" : "text-xs"}`}
            />
          </Link>

          {/* Desktop Navigation */}
          <div className="hidden lg:flex items-center gap-8">
            {NAV_LINKS.map((link) => (
              <a
                key={link.name}
                href={link.href}
                className={`text-sm transition-colors duration-300 relative group ${
                  isScrolled
                    ? "text-foreground/75 hover:text-foreground"
                    : "text-white/75 hover:text-white"
                }`}
              >
                {link.name}
                <span
                  className={`absolute -bottom-1 left-0 w-0 h-px transition-all duration-300 group-hover:w-full ${
                    isScrolled ? "bg-foreground" : "bg-white"
                  }`}
                />
              </a>
            ))}
          </div>

          {/* Desktop Controls */}
          <div className="hidden md:flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className={`p-2 rounded-full border transition-colors ${
                isScrolled
                  ? "border-border text-foreground hover:bg-accent"
                  : "border-white/20 text-white hover:bg-white/10"
              }`}
            >
              {theme === "dark" ? (
                <Sun className="w-4 h-4 text-[#fbbf24]" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>

            {user ? (
              <Button
                asChild
                size="sm"
                className={`rounded-full transition-all duration-500 ${
                  isScrolled
                    ? "bg-foreground hover:bg-foreground/90 text-background px-5 h-9 text-xs"
                    : "bg-white hover:bg-white/90 text-black px-6 h-9"
                }`}
              >
                <Link to="/dashboard">Go to Dashboard</Link>
              </Button>
            ) : (
              <>
                <Link
                  to="/login"
                  className={`px-3 py-1.5 transition-all duration-500 ${
                    isScrolled
                      ? "text-xs font-medium text-foreground/80 hover:text-foreground"
                      : "text-sm font-medium text-white/80 hover:text-white"
                  }`}
                >
                  Login
                </Link>
                <Button
                  asChild
                  size="sm"
                  className={`rounded-full transition-all duration-500 ${
                    isScrolled
                      ? "bg-foreground hover:bg-foreground/90 text-background px-5 h-9 text-xs"
                      : "bg-white hover:bg-white/90 text-black px-6 h-9"
                  }`}
                >
                  <Link to="/register">Sign Up</Link>
                </Button>
              </>
            )}
          </div>

          {/* Mobile Controls */}
          <div className="flex md:hidden items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className={`p-2 rounded-full border transition-colors ${
                isScrolled || isMobileMenuOpen
                  ? "border-border text-foreground"
                  : "border-white/20 text-white"
              }`}
            >
              {theme === "dark" ? (
                <Sun className="w-4 h-4 text-[#fbbf24]" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className={`p-2 transition-colors duration-500 ${
                isScrolled || isMobileMenuOpen ? "text-foreground" : "text-white"
              }`}
              aria-label="Toggle menu"
            >
              {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </nav>

      {/* Mobile Full Screen Overlay */}
      <div
        className={`md:hidden fixed inset-0 bg-background z-40 transition-all duration-500 ${
          isMobileMenuOpen
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        }`}
        style={{ top: 0 }}
      >
        <div className="flex flex-col h-full px-8 pt-24 pb-8">
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(false)}
            aria-label="Close menu"
            className="self-end p-2 text-foreground"
          >
            <X className="w-6 h-6" />
          </button>

          <div className="flex-1 flex flex-col justify-center gap-6">
            {NAV_LINKS.map((link, i) => (
              <a
                key={link.name}
                href={link.href}
                onClick={() => setIsMobileMenuOpen(false)}
                className={`text-4xl font-display text-foreground hover:text-muted-foreground transition-all duration-500 ${
                  isMobileMenuOpen ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
                }`}
                style={{ transitionDelay: isMobileMenuOpen ? `${i * 60}ms` : "0ms" }}
              >
                {link.name}
              </a>
            ))}
          </div>

          <div className="flex gap-4 pt-6 border-t border-border">
            {user ? (
              <Button asChild className="flex-1 rounded-full h-12 text-base">
                <Link to="/dashboard" onClick={() => setIsMobileMenuOpen(false)}>
                  Go to Dashboard
                </Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="outline" className="flex-1 rounded-full h-12 text-base">
                  <Link to="/login" onClick={() => setIsMobileMenuOpen(false)}>
                    Login
                  </Link>
                </Button>
                <Button asChild className="flex-1 rounded-full h-12 text-base">
                  <Link to="/register" onClick={() => setIsMobileMenuOpen(false)}>
                    Sign Up
                  </Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
