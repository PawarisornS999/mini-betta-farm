import * as React from "react";
import { cn } from "@/lib/utils";

export function Input({ className, type = "text", ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-10 w-full min-w-0 rounded-xl border border-black/10 bg-white px-3 py-2 text-sm text-[#252522] shadow-sm shadow-black/[0.02] outline-none transition-colors placeholder:text-[#9a9a93] focus-visible:border-[#d89232] focus-visible:ring-2 focus-visible:ring-[#d89232]/15 disabled:cursor-not-allowed disabled:bg-[#f2f2ef] disabled:text-[#92928a] aria-invalid:border-red-500 aria-invalid:focus-visible:ring-red-500/15",
        className,
      )}
      {...props}
    />
  );
}
