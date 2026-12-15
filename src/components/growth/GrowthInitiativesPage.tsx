import { BackButton } from "@/components/ui/BackButton";
import { GrowthInitiativesBoard } from "./GrowthInitiativesBoard";

export function GrowthInitiativesPage() {
  return (
    <div className="mx-auto max-w-[1400px] space-y-6 p-6 md:p-8">
      <div className="space-y-2 border-b pb-5">
        <BackButton to="/dashboard" label="Back to Dashboard" />
        <div>
          <h1 className="text-3xl font-black tracking-tight">Growth Initiatives</h1>
          <p className="text-sm text-muted-foreground">
            Track company initiatives, status updates, stage progress, assignees, and priorities. Anyone on the team can add or update items.
          </p>
        </div>
      </div>

      <GrowthInitiativesBoard />
    </div>
  );
}
