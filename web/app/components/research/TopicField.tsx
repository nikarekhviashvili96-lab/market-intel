"use client";

// The topic of a Research report: one field where anything can be typed, with the list's names as suggestions (the owner's
// order of 2026-12-29, point 2). The list opens with the field; what is typed is never changed by itself.
import { BANKING, TOPIC_MAX, TOPICS } from "@/lib/research-request";
import Combobox from "./Combobox";

const NAMES: string[] = [BANKING, ...Object.values(TOPICS)];

export default function TopicField(field: { value: string; onValue: (value: string) => void; className: string }) {
  const words = field.value.trim().toLowerCase();
  const whole = NAMES.some((name) => name.toLowerCase() === words); // a name taken: the others are offered again
  const names = whole ? NAMES : NAMES.filter((name) => name.toLowerCase().includes(words));
  return <Combobox label="Topic" listLabel="Topics" placeholder="Type, or choose from the list" maxLength={TOPIC_MAX} names={names} {...field} />;
}
