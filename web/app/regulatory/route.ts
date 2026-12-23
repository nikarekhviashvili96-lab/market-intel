// /regulatory (SPEC-0018 REQ-1817): the first Regulatory tab the reader sees. A route handler for the reason
// app/news/route.ts gives.
import { toFirstTab } from "@/lib/first-tab";

export const GET = () => toFirstTab("/regulatory");
