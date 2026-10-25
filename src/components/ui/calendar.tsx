"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight, ChevronDown } from "lucide-react";
import { DayPicker } from "react-day-picker";
import { cn } from "@/lib/utils";

export function Calendar({ className, classNames, showOutsideDays = true, ...props }: React.ComponentProps<typeof DayPicker>) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn("relative p-2 text-sm", className)}
      classNames={{
        months: "flex flex-col gap-4",
        month: "space-y-3",
        month_caption: "pointer-events-none relative flex h-9 items-center justify-center",
        caption_label: "text-sm font-semibold",
        nav: "absolute inset-x-2 top-2 z-10 flex h-9 items-center justify-between",
        button_previous: "inline-flex size-8 items-center justify-center rounded-lg text-[#77776f] hover:bg-[#f4f4f1] disabled:opacity-40",
        button_next: "inline-flex size-8 items-center justify-center rounded-lg text-[#77776f] hover:bg-[#f4f4f1] disabled:opacity-40",
        month_grid: "border-collapse",
        weekdays: "flex",
        weekday: "w-9 text-center text-xs font-medium text-[#92928a]",
        week: "mt-1 flex",
        day: "size-9 p-0 text-center",
        day_button: "inline-flex size-9 items-center justify-center rounded-lg font-normal hover:bg-[#f4f4f1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d89232]/40",
        selected: "[&>button]:bg-[#252522] [&>button]:text-white [&>button]:hover:bg-[#252522]",
        today: "[&>button]:font-semibold [&>button]:text-[#b36d22]",
        outside: "[&>button]:text-[#b9b9b3]",
        disabled: "[&>button]:cursor-not-allowed [&>button]:opacity-30",
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation, ...chevronProps }) => {
          const Icon = orientation === "left" ? ChevronLeft : orientation === "right" ? ChevronRight : ChevronDown;
          return <Icon className="size-4" aria-hidden="true" {...chevronProps} />;
        },
      }}
      {...props}
    />
  );
}
