// A report in one line: what it is, the day it was filed, and its address at the source.
import type { Report } from "@/lib/companies/view";
import { SOURCE_LINK } from "@/lib/issue-look";

export function ReportLine({ report }: { report: Report }) {
  const text = `${report.text}${report.amended ? ", an amended report" : ""}, filed ${report.filed}`;
  return report.href ? (
    <a href={report.href} {...SOURCE_LINK} className="inline-flex min-h-11 items-center text-primary underline underline-offset-2 sm:min-h-6">
      {text}
    </a>
  ) : (
    <span>{text}</span>
  );
}
