import { cn } from "@/lib/utils";

export function ResultStamp({
  status,
  className,
}: {
  status: "pass" | "fail";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "stamp animate-stamp text-2xl",
        status === "pass" ? "text-pass" : "text-fail",
        className,
      )}
    >
      {status === "pass" ? "Pass" : "Fail"}
    </span>
  );
}
