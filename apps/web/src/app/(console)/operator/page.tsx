import { OperatorPanel } from "@/components/operator-panel";
import { PageHead } from "@/components/ui";

export default function OperatorPage() {
  return (
    <div className="pb-10">
      <PageHead title="Operator" sub="Close epochs, bill borrowers, and approve large limit changes. Every action is logged to HCS." />
      <OperatorPanel />
    </div>
  );
}
