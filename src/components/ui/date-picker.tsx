"use client";

import * as React from "react";
import { format, isAfter, isBefore, startOfDay } from "date-fns";
import { enUS, th } from "date-fns/locale";
import { CalendarDays } from "lucide-react";
import { cn } from "@/lib/utils";
import { Calendar } from "./calendar";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

type DatePickerProps = {
  value?: Date;
  onChange: (date: Date | undefined) => void;
  placeholder?: string;
  locale?: "th" | "en";
  disabled?: boolean;
  fromDate?: Date;
  toDate?: Date;
  name?: string;
  id?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  className?: string;
};

export function DatePicker({ value, onChange, placeholder, locale = "th", disabled, fromDate, toDate, name, id, className, ...ariaProps }: DatePickerProps) {
  const [open, setOpen] = React.useState(false);
  const dateLocale = locale === "th" ? th : enUS;
  const label = placeholder ?? (locale === "th" ? "เลือกวันที่" : "Pick a date");

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          disabled={disabled}
          data-slot="date-picker"
          className={cn("flex h-10 w-full items-center justify-between gap-3 rounded-xl border border-black/10 bg-white px-3 text-left text-sm text-[#252522] shadow-sm shadow-black/[0.02] outline-none transition-colors hover:border-black/20 focus-visible:border-[#d89232] focus-visible:ring-2 focus-visible:ring-[#d89232]/15 disabled:cursor-not-allowed disabled:bg-[#f2f2ef] disabled:text-[#92928a] aria-invalid:border-red-500", className)}
          {...ariaProps}
        >
          <span className={cn("truncate", !value && "text-[#9a9a93]")}>{value ? format(value, "PPP", { locale: dateLocale }) : label}</span>
          <CalendarDays className="size-4 shrink-0 text-[#77776f]" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      {name && <input type="hidden" name={name} value={value ? format(value, "yyyy-MM-dd") : ""} />}
      <PopoverContent>
        <Calendar
          mode="single"
          selected={value}
          defaultMonth={value}
          onSelect={(date) => { onChange(date); if (date) setOpen(false); }}
          disabled={(date) => Boolean((fromDate && isBefore(startOfDay(date), startOfDay(fromDate))) || (toDate && isAfter(startOfDay(date), startOfDay(toDate))))}
          locale={dateLocale}
          autoFocus
        />
      </PopoverContent>
    </Popover>
  );
}
