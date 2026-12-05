import { OperatorPanel } from "@/components/operator-panel";
import { PageHead } from "@/components/ui";

export default function OperatorPage() {
  return (
    <main className="pb-10">
      <PageHead title="Operator" sub="Tutup epoch, tagih peminjam, setujui perubahan batas besar. Semua aksi dicatat ke HCS." />
      <OperatorPanel />
    </main>
  );
}
