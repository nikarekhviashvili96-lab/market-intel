// /news (SPEC-0018 REQ-1817): the first News tab the reader sees. A route handler, not a page: with Cache Components a
// page's answer has begun (status 200) before the role is known, so a page could not answer with a redirect's status.
import { toFirstTab } from "@/lib/first-tab";

export const GET = () => toFirstTab("/news");
