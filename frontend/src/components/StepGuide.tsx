import { Check } from "lucide-react";
import type { DocumentInfo, SplitPart } from "../types/api";

interface StepGuideProps {
  doc: DocumentInfo | null;
  splits: SplitPart[];
}

export function StepGuide({ doc, splits }: StepGuideProps) {
  const step1Done = Boolean(doc);
  const step2Done = Boolean(
    doc && (doc.scanned_pages === 0 || (doc.ocr_status === "completed" && doc.has_ocr_pdf))
  );
  const step3Done = splits.length > 0;

  const currentStep = !step1Done ? 1 : !step2Done ? 2 : 3;

  const steps = [
    { num: 1, label: "Enviar PDF dos autos", done: step1Done },
    { num: 2, label: "Ler páginas escaneadas", done: step2Done },
    { num: 3, label: "Dividir e baixar para IA", done: step3Done },
  ];

  return (
    <nav aria-label="Etapas do preparo" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
      {steps.map((step) => {
        const isCurrent = currentStep === step.num;
        return (
          <div
            key={step.num}
            className="flex items-center gap-3 rounded-xl px-4 py-3 text-xs"
            style={{
              backgroundColor: isCurrent ? "var(--bg-raised)" : "var(--bg-card)",
              border: `1px solid ${
                isCurrent ? "var(--accent)" : "var(--border-hairline)"
              }`,
            }}
          >
            <span
              className="font-mono-num flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-medium"
              style={{
                backgroundColor: step.done
                  ? "var(--pos)"
                  : isCurrent
                    ? "var(--accent)"
                    : "var(--bg-page)",
                color: step.done || isCurrent ? "#141415" : "var(--text-muted)",
              }}
            >
              {step.done ? <Check className="h-3.5 w-3.5" strokeWidth={2} /> : step.num}
            </span>
            <span
              className="font-medium"
              style={{
                color: isCurrent || step.done ? "var(--text-primary)" : "var(--text-muted)",
              }}
            >
              {step.label}
            </span>
          </div>
        );
      })}
    </nav>
  );
}
