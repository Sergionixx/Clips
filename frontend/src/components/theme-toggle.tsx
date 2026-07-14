"use client";

import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <Button variant="ghost" size="icon" className="w-8 h-8 opacity-0" />;
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      className="w-8 h-8 rounded-full border border-stone-800/80 text-stone-400 hover:text-white"
      onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
      title="Toggle Dark/Light Mode"
    >
      {theme === "dark" ? (
        <Sun className="w-4 h-4" />
      ) : (
        <Moon className="w-4 h-4" />
      )}
      <span className="sr-only">Toggle theme</span>
    </Button>
  );
}
