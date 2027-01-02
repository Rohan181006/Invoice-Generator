"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Plus,
  Printer,
  Trash2,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  FormProvider,
  useFieldArray,
  useForm,
  useFormContext,
  useWatch,
  type Control,
  type FieldPath,
} from "react-hook-form";
import { DeleteInvoiceButton } from "@/components/invoices/delete-invoice-button";
import { InvoiceDocument } from "@/components/invoices/invoice-document";
import { Button } from "@/components/ui/button";
import { DatePickerInput } from "@/components/ui/date-picker";
import { FieldError } from "@/components/ui/field-error";

const LazyDialog = dynamic(
  () => import("@/components/ui/dialog").then((m) => m.Dialog),
  { ssr: false },
);
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, type SelectOption } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { DEFAULT_ACCENT_COLOR } from "@/lib/company/accent";
import { jurisdictionSentence } from "@/lib/company/jurisdiction";
import { determineGstType, type GstType } from "@/lib/gst/calculate";
import { SHIPMENT_FIELD_LABELS } from "@/lib/invoices/shipment-labels";
import { emptyShipmentRow, getShipmentRequirementErrors } from "@/lib/invoices/shipment-row";
import {
  calculateFromForm,
  mergeNotesIntoTerms,
  ratesForChangedSupply,
  toLibraryParticularInput,
} from "@/lib/gst/invoice-mapper";
import {
  bpsToPercent,
  formatINR,
  paiseToRupees,
  percentToBps,
  rupeesToPaise,
} from "@/lib/gst/money";
import type { InvoiceDetail } from "@/lib/invoices/serialize";
import type {
  ParticularSummary,
  RecipientDetail,
  WorkspaceParticularSummary,
} from "@/lib/recipients/serialize";
import { cn, parseNumericInput, sanitizeNumericInput } from "@/lib/utils";
import {
  invoiceFormSchema,
  invoiceParticularFormSchema,
  type InvoiceFormValues,
  type InvoiceParticularFormValue,
} from "@/schemas/invoice";
import type { CompanyProfileValues } from "@/schemas/tenant";
import type { InvoicePrintModel } from "@/services/invoice-print.service";

export type RecipientOption = {
  id: string;
  name: string;
  gstin: string;
  stateCode: string;
  email?: string;
  phone?: string;
  address?: RecipientDetail["address"];
  city?: string;
  state?: string;
};

type Props = {
  pageTitle?: string;
  recipients: RecipientOption[];
  initialRecipient?: RecipientOption;
  issuerStateCode: string;
  issuerProfile?: CompanyProfileValues;
  defaultTerms: string;
  defaultNotes: string;
  initialInvoice?: InvoiceDetail;
  sharedParticulars?: WorkspaceParticularSummary[];
  canEdit?: boolean;
  canDelete?: boolean;
  canFinalize?: boolean;
};

type SaveVariables = {
  values: InvoiceFormValues;
  mode: "manual" | "autosave";
};

type InvoiceReview = { revision: number; reviewKey: string; model: InvoicePrintModel };

function formatAddressString(recipient?: RecipientOption): string {
  if (!recipient) {
    return "";
  }
  if (recipient.address) {
    return [
      recipient.address.line1,
      recipient.address.line2,
      recipient.address.city,
      recipient.address.state,
      recipient.address.pincode,
    ]
      .filter(Boolean)
      .join(", ");
  }
  return [recipient.city, recipient.state].filter(Boolean).join(", ");
}

function recipientInitials(name: string): string {
  const [a, b] = name.trim().split(/\s+/).filter(Boolean);
  if (!a) {
    return "RC";
  }
  if (!b) {
    return a.slice(0, 2).toUpperCase();
  }
  return `${a[0] ?? ""}${b[0] ?? ""}`.toUpperCase();
}

function ratesForGstType(gstType: GstType) {
  return gstType === "INTRA_STATE"
    ? { cgstPercent: 9, sgstPercent: 9, igstPercent: 0 }
    : { cgstPercent: 0, sgstPercent: 0, igstPercent: 18 };
}

function isBlankParticularRow(row: InvoiceParticularFormValue): boolean {
  return (
    row.description.trim() === "" &&
    (row.sacCode ?? "").trim() === "" &&
    Number(row.amountRupees ?? 0) === 0
  );
}

function buildDefaults(props: Props): InvoiceFormValues {
  if (props.initialInvoice) {
    const values = props.initialInvoice.values;
    return { ...values, shipmentRows: values.shipmentRows.length ? values.shipmentRows : [emptyShipmentRow()] };
  }

  return {
    recipientId: "",
    invoiceNumber: "",
    invoiceDate: new Date().toISOString().slice(0, 10),
    placeOfSupplyStateCode: props.issuerStateCode,
    gstType: "INTRA_STATE",
    gstTypeOverridden: false,
    shipper: "",
    issuerBillNumber: "",
    recipientName: "",
    recipientGstin: "",
    shipmentRows: [emptyShipmentRow()],
    particulars: [
      {
        description: "",
        sacCode: "",
        taxType: "TAXABLE",
        amountRupees: 0,
        ...ratesForGstType("INTRA_STATE"),
      },
    ],
    advancePaidRupees: 0,
    signatureEnabled: true,
    terms: mergeNotesIntoTerms(props.defaultTerms, props.defaultNotes),
    notes: "",
  };
}

function FieldDate({
  name,
  label,
  placeholder,
}: {
  name: FieldPath<InvoiceFormValues>;
  label: string;
  placeholder?: string;
}) {
  const { control, setValue } = useFormContext<InvoiceFormValues>();
  const value = useWatch({ control, name });
  return (
    <div className="space-y-1.5">
      <Label htmlFor={name} className="text-xs font-medium text-muted-foreground">
        {label}
      </Label>
      <DatePickerInput
        id={name}
        value={typeof value === "string" ? value : ""}
        placeholder={placeholder ?? "Select date"}
        onChange={(iso) =>
          setValue(name, iso as never, {
            shouldDirty: true,
            shouldValidate: true,
          })
        }
      />
    </div>
  );
}

function Field({
  name,
  label,
  type = "text",
  step,
  placeholder,
  disabled = false,
  emptyAsNull = false,
}: {
  name: FieldPath<InvoiceFormValues>;
  label: string;
  type?: "text" | "date" | "number" | "email";
  step?: string;
  placeholder?: string;
  disabled?: boolean;
  emptyAsNull?: boolean;
}) {
  const { register } = useFormContext<InvoiceFormValues>();

  if (type === "date") {
    return <FieldDate name={name} label={label} placeholder={placeholder} />;
  }

  if (type === "number") {
    const allowDecimal = step !== "1";
    const registration = register(name, {
      setValueAs: (value) => emptyAsNull && String(value ?? "").trim() === "" ? null : parseNumericInput(value),
    });
    return (
      <div className="space-y-1.5">
        <Label htmlFor={name} className="text-xs font-medium text-muted-foreground">
          {label}
        </Label>
        <Input
          id={name}
          type="text"
          inputMode={allowDecimal ? "decimal" : "numeric"}
          placeholder={placeholder}
          disabled={disabled}
          {...registration}
          onChange={(event) => {
            const clean = sanitizeNumericInput(event.target.value, allowDecimal);
            if (clean !== event.target.value) {
              event.target.value = clean;
            }
            return registration.onChange(event);
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <Label htmlFor={name} className="text-xs font-medium text-muted-foreground">
        {label}
      </Label>
      <Input
        id={name}
        type={type}
        placeholder={placeholder}
        disabled={disabled}
        {...register(name)}
      />
    </div>
  );
}

const DeleteInvoiceHeaderAction = memo(function DeleteInvoiceHeaderAction({
  control,
  activeInvoiceId,
}: {
  control: Control<InvoiceFormValues>;
  activeInvoiceId: string;
}) {
  const invoiceNumber = useWatch({ control, name: "invoiceNumber" });
  return (
    <DeleteInvoiceButton
      invoiceId={activeInvoiceId}
      invoiceNumber={invoiceNumber}
      redirectTo="/invoices"
      variant="outline"
      size="default"
    />
  );
});

const InvoiceTotalsSummary = memo(function InvoiceTotalsSummary({
  control,
}: {
  control: Control<InvoiceFormValues>;
}) {
  const [particulars, advancePaidRupees, gstType] = useWatch({
    control,
    name: ["particulars", "advancePaidRupees", "gstType"],
  });

  const calculation = useMemo(
    () =>
      calculateFromForm({
        particulars: particulars ?? [],
        advancePaidRupees: advancePaidRupees ?? 0,
        gstType: gstType ?? "INTRA_STATE",
      } as InvoiceFormValues),
    [particulars, advancePaidRupees, gstType],
  );

  return (
    <div className="flex flex-col justify-end rounded-[12px] border border-border bg-panel px-4 py-2.5 text-xs">
      <div className="flex justify-between">
        <span className="text-muted-foreground">Grand total</span>
        <span className="font-semibold text-heading">{formatINR(calculation.grandTotal)}</span>
      </div>
      <div className="mt-1 flex justify-between">
        <span className="text-muted-foreground">Balance due</span>
        <span className="font-semibold text-heading">{formatINR(calculation.balanceDue)}</span>
      </div>
    </div>
  );
});

const ParticularItemRow = memo(function ParticularItemRow({
  index,
  expanded,
  canMoveDown,
  canRemove,
  amountsUnlocked,
  onToggleExpand,
  onSaveToLibrary,
  onMoveRow,
  onRequestDelete,
}: {
  index: number;
  expanded: boolean;
  canMoveDown: boolean;
  canRemove: boolean;
  amountsUnlocked: boolean;
  onToggleExpand: (index: number) => void;
  onSaveToLibrary: (index: number) => void;
  onMoveRow: (from: number, to: number) => void;
  onRequestDelete: (index: number) => void;
}) {
  const { register } = useFormContext<InvoiceFormValues>();
  return (
    <div className="space-y-2.5 rounded-[12px] border border-border bg-card p-3">
      <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
        <Input
          aria-label={`Item ${index + 1} description`}
          placeholder={`Item #${index + 1} description`}
          {...register(`particulars.${index}.description`)}
        />
        <Field
          name={`particulars.${index}.amountRupees`}
          label="Amount (Rs)"
          type="number"
          step="0.01"
          disabled={!amountsUnlocked}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <button
          type="button"
          onClick={() => onToggleExpand(index)}
          className="inline-flex min-h-10 items-center gap-1 py-2 font-medium text-muted-foreground hover:text-heading sm:min-h-0 sm:py-0"
        >
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          <span>SAC &amp; GST rates</span>
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button type="button" variant="ghost" size="sm" onClick={() => onSaveToLibrary(index)}>
            Save to library
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onMoveRow(index, index - 1)}
            disabled={index === 0}
          >
            Up
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onMoveRow(index, index + 1)}
            disabled={!canMoveDown}
          >
            Down
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => onRequestDelete(index)}
            disabled={!canRemove}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Remove</span>
          </Button>
        </div>
      </div>

      {expanded && (
        <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-3">
          <Field name={`particulars.${index}.sacCode`} label="SAC code" />
          <div className="space-y-1.5">
            <Label
              htmlFor={`particulars.${index}.taxType`}
              className="text-xs font-medium text-muted-foreground"
            >
              Tax type
            </Label>
            <select
              id={`particulars.${index}.taxType`}
              disabled={!amountsUnlocked}
              className="flex h-11 w-full rounded-[8px] border border-input bg-card px-3 text-sm text-foreground focus-visible:border-[1.5px] focus-visible:border-ring focus-visible:shadow-glow focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-muted disabled:text-placeholder"
              {...register(`particulars.${index}.taxType`)}
            >
              <option value="TAXABLE">Taxable</option>
              <option value="NON_TAXABLE">Non-taxable</option>
            </select>
          </div>
          <Field
            name={`particulars.${index}.cgstPercent`}
            label="CGST %"
            type="number"
            step="0.01"
            disabled={!amountsUnlocked}
          />
          <Field
            name={`particulars.${index}.sgstPercent`}
            label="SGST %"
            type="number"
            step="0.01"
            disabled={!amountsUnlocked}
          />
          <Field
            name={`particulars.${index}.igstPercent`}
            label="IGST %"
            type="number"
            step="0.01"
            disabled={!amountsUnlocked}
          />
        </div>
      )}
    </div>
  );
});

const InvoicePreviewPane = memo(function InvoicePreviewPane({
  control,
  defaultValues,
  activeInvoiceId,
  selectedRecipient,
  issuerStateCode,
  issuerProfile,
  defaultTerms,
  initialInvoice,
  isSaving,
  disabledReason,
  onOpenFullPreview,
}: {
  control: Control<InvoiceFormValues>;
  defaultValues: InvoiceFormValues;
  activeInvoiceId?: string;
  selectedRecipient?: RecipientOption;
  issuerStateCode: string;
  issuerProfile: CompanyProfileValues;
  defaultTerms: string;
  initialInvoice?: InvoiceDetail;
  isSaving: boolean;
  disabledReason: string | null;
  onOpenFullPreview: () => void;
}) {
  const watched = useWatch({ control, defaultValue: defaultValues });
  const [debouncedValues, setDebouncedValues] = useState<InvoiceFormValues>(defaultValues);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedValues(watched as InvoiceFormValues);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [watched]);

  const deferredValues = useDeferredValue(debouncedValues);

  const calculation = useMemo(() => calculateFromForm(deferredValues), [deferredValues]);

  const previewModel = useMemo<InvoicePrintModel>(() => {
    const defaultBank =
      issuerProfile.bankAccounts.find((account) => account.isDefault) ??
      issuerProfile.bankAccounts[0];
    const safeNumber = (v: unknown) =>
      typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0;

    return {
      id: activeInvoiceId ?? "preview",
      invoiceNumber:
        (deferredValues.invoiceNumber ?? "").trim() || "DRAFT",
      status: initialInvoice?.status ?? "DRAFT",
      paymentStatus: initialInvoice?.paymentStatus ?? "UNPAID",
      payments: initialInvoice?.payments ?? [],
      invoiceDate: deferredValues.invoiceDate || new Date().toISOString().slice(0, 10),
      gstType: deferredValues.gstType === "INTER_STATE" ? "INTER_STATE" : "INTRA_STATE",
      placeOfSupplyStateCode: deferredValues.placeOfSupplyStateCode || issuerStateCode,
      shipper: deferredValues.shipper ?? "",
      issuerBillNumber: deferredValues.issuerBillNumber ?? "",
      issuer: {
        name: issuerProfile.name,
        address: {
          line1: issuerProfile.address.line1,
          line2: issuerProfile.address.line2 ?? "",
          city: issuerProfile.address.city,
          state: issuerProfile.address.state,
          stateCode: issuerProfile.address.stateCode,
          pincode: issuerProfile.address.pincode,
        },
        email: issuerProfile.email ?? "",
        phone: issuerProfile.phone ?? "",
        gstin: issuerProfile.gstin ?? "",
        pan: "",
        jurisdiction: "",
        highCourtCity: issuerProfile.highCourtCity ?? "",
        logoFileId: issuerProfile.logoFileId ?? "",
        signatureFileId: issuerProfile.signatureFileId ?? "",
      },
      recipient: {
        name: deferredValues.recipientName || selectedRecipient?.name || "",
        addressText: deferredValues.recipientAddressOverride,
        address: selectedRecipient?.address ?? {
          line1: "",
          line2: "",
          city: selectedRecipient?.city ?? "",
          state: selectedRecipient?.state ?? "",
          stateCode:
            selectedRecipient?.stateCode ?? deferredValues.placeOfSupplyStateCode ?? "",
          pincode: "",
        },
        gstin: deferredValues.recipientGstin ?? "",
        email: selectedRecipient?.email ?? "",
        phone: selectedRecipient?.phone ?? "",
      },
      bank: defaultBank
        ? {
            accountNumber: defaultBank.accountNumber,
            bankName: defaultBank.bankName,
            branch: defaultBank.branch,
            ifsc: defaultBank.ifsc,
          }
        : undefined,
      shipmentRows: (deferredValues.shipmentRows ?? []).map((row, index) => ({
        _id: { toString: () => `ship-${index}` } as InvoicePrintModel["shipmentRows"][number]["_id"],
        beSbNo: row.beSbNo ?? "",
        beSbDate: row.beSbDate ?? "",
        description: row.description ?? "",
        duty: rupeesToPaise(safeNumber(row.dutyRupees)),
        assessableValue: rupeesToPaise(safeNumber(row.assessableValueRupees)),
        packages: safeNumber(row.packages),
        weight: safeNumber(row.weight),
        hawbNo: row.hawbNo ?? "",
        hawbDate: row.hawbDate ?? "",
        mawbNo: row.mawbNo ?? "",
        mawbDate: row.mawbDate ?? "",
      })),
      particulars: (deferredValues.particulars ?? []).map((line, index) => {
        const amount = rupeesToPaise(safeNumber(line.amountRupees));
        const calcLine = calculation.lines[index];
        return {
          _id: { toString: () => `line-${index}` } as InvoicePrintModel["particulars"][number]["_id"],
          serialNo: index + 1,
          description: line.description || "—",
          sacCode: line.sacCode ?? "",
          nonTaxableAmount: line.taxType === "NON_TAXABLE" ? amount : 0,
          taxableAmount: line.taxType === "TAXABLE" ? amount : 0,
          cgstRate: percentToBps(safeNumber(line.cgstPercent)),
          sgstRate: percentToBps(safeNumber(line.sgstPercent)),
          igstRate: percentToBps(safeNumber(line.igstPercent)),
          cgstAmount: calcLine?.cgstAmount ?? 0,
          sgstAmount: calcLine?.sgstAmount ?? 0,
          igstAmount: calcLine?.igstAmount ?? 0,
        };
      }),
      totals: {
        totalNonTaxable: calculation.totalNonTaxable,
        totalTaxable: calculation.totalTaxable,
        totalCGST: calculation.totalCGST,
        totalSGST: calculation.totalSGST,
        totalIGST: calculation.totalIGST,
        grandTotal: calculation.grandTotal,
        advancePaid: calculation.advancePaid,
        balanceDue: calculation.balanceDue,
        amountInWords: calculation.amountInWords,
      },
      terms: deferredValues.terms || defaultTerms || "",
      signatureEnabled: deferredValues.signatureEnabled,
      accentColor: issuerProfile.accentColor || DEFAULT_ACCENT_COLOR,
    };
  }, [
    activeInvoiceId,
    calculation,
    defaultTerms,
    deferredValues,
    initialInvoice,
    issuerProfile,
    issuerStateCode,
    selectedRecipient,
  ]);

  return (
    <div className="flex flex-col rounded-[12px] border border-border bg-card p-3 shadow-soft">
      <div className="mb-3 flex items-center justify-between gap-3 px-1">
        <h2 className="font-display text-[22px] font-bold leading-[28px] text-heading">
          Live preview
        </h2>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isSaving || Boolean(disabledReason)}
          onClick={onOpenFullPreview}
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Open full preview</span>
        </Button>
      </div>
      <p className="no-print mb-3 px-1 text-xs text-muted-foreground">
        In the print dialog, set Margins to None and untick Headers and footers if they still
        appear.
      </p>
      {disabledReason && (
        <div
          role="status"
          className="mb-3 rounded-[8px] bg-status-partial-bg px-3 py-2 text-xs font-medium text-status-partial"
        >
          {disabledReason}
        </div>
      )}
      <div
        tabIndex={0}
        role="region"
        aria-label="Invoice live preview"
        className="max-h-[calc(100vh-14rem)] flex-1 overflow-auto rounded-[8px] border border-border shadow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <InvoiceDocument model={previewModel} preview />
      </div>
    </div>
  );
});

export function InvoiceForm(props: Props) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [activeInvoiceId, setActiveInvoiceId] = useState<string | undefined>(
    props.initialInvoice?.id,
  );
  const activeInvoiceIdRef = useRef<string | undefined>(props.initialInvoice?.id);
  const [message, setMessage] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [libraryMode, setLibraryMode] = useState<"recipient" | "shared" | null>(null);
  const [librarySearch, setLibrarySearch] = useState("");
  const [sharedSearch, setSharedSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [sharedSelectedIds, setSharedSelectedIds] = useState<Set<string>>(new Set());
  const [previewOpen, setPreviewOpen] = useState(true);
  const [recipientSearch, setRecipientSearch] = useState("");
  const [selectedSearchRecipient, setSelectedSearchRecipient] = useState<RecipientOption>();
  const [review, setReview] = useState<InvoiceReview | null>(null);
  const reviewedValues = useRef("");
  const [reviewing, setReviewing] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [detailsConfirmed, setDetailsConfirmed] = useState(Boolean(props.initialInvoice));
  const [pendingDeleteRow, setPendingDeleteRow] = useState<{
    kind: "particular" | "shipment";
    index: number;
  } | null>(null);
  const [expandedItems, setExpandedItems] = useState<Record<number, boolean>>({});
  const libraryOpen = libraryMode === "recipient";
  const sharedOpen = libraryMode === "shared";

  const defaults = useMemo(() => buildDefaults(props), [props]);

  const form = useForm<InvoiceFormValues>({
    resolver: zodResolver(invoiceFormSchema),
    defaultValues: defaults,
    mode: "onChange",
  });
  const { control, register, watch, getValues, setValue, handleSubmit, formState } = form;

  const particularsArray = useFieldArray({
    control,
    name: "particulars",
    keyName: "fieldId",
  });
  const shipmentArray = useFieldArray({
    control,
    name: "shipmentRows",
    keyName: "fieldId",
  });

  const recipientId = useWatch({ control, name: "recipientId" });
  const placeOfSupply = useWatch({ control, name: "placeOfSupplyStateCode" });
  const gstTypeOverridden = useWatch({ control, name: "gstTypeOverridden" });
  const gstType = useWatch({ control, name: "gstType" });
  const invoiceDateValue = useWatch({ control, name: "invoiceDate" });
  const signatureEnabled = useWatch({ control, name: "signatureEnabled" });
  const watchedValues = useWatch({ control }) as InvoiceFormValues;

  const selectedRecipient = useMemo(
    () => props.recipients.find((item) => item.id === recipientId) ??
      (selectedSearchRecipient?.id === recipientId ? selectedSearchRecipient : undefined) ??
      (props.initialRecipient?.id === recipientId ? props.initialRecipient : undefined),
    [props.recipients, props.initialRecipient, recipientId, selectedSearchRecipient],
  );
  const searchTerm = useDeferredValue(recipientSearch.trim());
  const recipientSearchQuery = useQuery({
    queryKey: ["invoice-recipients", props.recipients[0]?.id, searchTerm],
    enabled: Boolean(searchTerm),
    queryFn: async ({ signal }) => {
      const response = await fetch(`/api/recipients?view=options&pageSize=100&search=${encodeURIComponent(searchTerm)}`, { signal });
      if (!response.ok) throw new Error("Could not search recipients");
      const { items } = await response.json() as { items: RecipientDetail[] };
      return items.map((item): RecipientOption => ({ ...item, stateCode: item.address.stateCode }));
    },
  });

  const prevRecipientIdRef = useRef<string>(defaults.recipientId);
  useEffect(() => {
    if (!selectedRecipient || prevRecipientIdRef.current === recipientId) {
      return;
    }
    prevRecipientIdRef.current = recipientId;
    setValue("recipientName", selectedRecipient.name, { shouldDirty: true });
    setValue("recipientGstin", selectedRecipient.gstin ?? "", { shouldDirty: true });
    setValue("placeOfSupplyStateCode", selectedRecipient.stateCode, { shouldDirty: true });
    setValue("recipientAddressOverride", "", { shouldDirty: true });
  }, [recipientId, selectedRecipient, setValue]);

  useEffect(() => {
    if (!gstTypeOverridden) {
      setValue("gstType", determineGstType(props.issuerStateCode, placeOfSupply), {
        shouldDirty: true,
      });
    }
  }, [placeOfSupply, gstTypeOverridden, props.issuerStateCode, setValue]);

  const previousGstType = useRef(defaults.gstType);
  useEffect(() => {
    const previous = previousGstType.current;
    previousGstType.current = gstType;
    if (previous === gstType) return;

    getValues("particulars").forEach((line, index) => {
      const rates = ratesForChangedSupply(line, gstType);
      if (rates) setValue(`particulars.${index}`, { ...line, ...rates }, { shouldDirty: true });
    });
  }, [gstType, getValues, setValue]);

  const lastSavedRef = useRef<string>(
    props.initialInvoice ? JSON.stringify(props.initialInvoice.values) : "",
  );
  const savedInvoiceRef = useRef(props.initialInvoice);

  const saveMutation = useMutation<InvoiceDetail, Error, SaveVariables>({
    mutationFn: async ({ values: payload }) => {
      const currentId = activeInvoiceIdRef.current;
      const isNew = !currentId;
      const bodyPayload = isNew ? payload : { ...payload, revision: savedInvoiceRef.current?.revision };
      const response = await fetch(isNew ? "/api/invoices" : `/api/invoices/${currentId}`, {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      });
      if (response.status === 401) {
        throw new Error(
          "Your session expired. Please sign in again in another tab before saving.",
        );
      }
      const contentType = response.headers.get("content-type") ?? "";
      const data = contentType.includes("application/json")
        ? ((await response.json().catch(() => ({}))) as {
            invoice?: InvoiceDetail;
            error?: string;
          })
        : {};
      if (!response.ok || !data.invoice) {
        throw new Error(data.error ?? "Saving invoice failed");
      }
      return data.invoice;
    },
    onSuccess: (invoice, variables) => {
      const isFirstCreate = !activeInvoiceIdRef.current;
      activeInvoiceIdRef.current = invoice.id;
      savedInvoiceRef.current = invoice;
      setActiveInvoiceId(invoice.id);
      setSaveError(null);
      lastSavedRef.current = JSON.stringify(variables.values);
      const current = invoiceFormSchema.safeParse(getValues());
      const hasNewEdits = !current.success || JSON.stringify(current.data) !== lastSavedRef.current;
      setHasUnsavedChanges(hasNewEdits);
      const libraryIds = variables.values.particulars
        .map((line) => line.libraryId)
        .filter((id): id is string => Boolean(id));
      if (libraryIds.length > 0) {
        void fetch(`/api/recipients/${variables.values.recipientId}/particulars/use`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: libraryIds }),
        }).catch(() => undefined);
        void fetch("/api/particulars/use", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: libraryIds }),
        }).catch(() => undefined);
      }
      queryClient.invalidateQueries({ queryKey: ["invoices"] });
      setMessage(hasNewEdits ? "" : variables.mode === "autosave" ? "All changes saved" : "Invoice saved");
      if (isFirstCreate) {
        window.history.replaceState(null, "", `/invoices/${invoice.id}/edit`);
      }
    },
    onError: (error) => {
      setHasUnsavedChanges(true);
      setSaveError(error.message);
      setMessage(error.message);
    },
  });

  const saveAsyncRef = useRef(saveMutation.mutateAsync);
  useEffect(() => {
    saveAsyncRef.current = saveMutation.mutateAsync;
  }, [saveMutation.mutateAsync]);

  const saveInFlight = useRef<Promise<InvoiceDetail> | null>(null);
  const flushDraft = useCallback(async (mode: SaveVariables["mode"]) => {
    // Re-read the latest editable values after the current request settles.
    while (saveInFlight.current) await saveInFlight.current.catch(() => undefined);
    const parsed = invoiceFormSchema.safeParse(getValues());
    if (!parsed.success) return;
    if (JSON.stringify(parsed.data) === lastSavedRef.current && savedInvoiceRef.current) {
      return savedInvoiceRef.current;
    }
    const pending = saveAsyncRef.current({ values: parsed.data, mode });
    saveInFlight.current = pending;
    try {
      return await pending;
    } finally {
      saveInFlight.current = null;
    }
  }, [getValues]);

  useEffect(() => {
    if (props.canEdit === false) {
      return;
    }
    let timer: number | undefined;
    const subscription = watch(() => {
      setMessage("");
      setHasUnsavedChanges(true);
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
      timer = window.setTimeout(() => {
        void flushDraft("autosave").catch(() => undefined);
      }, 1800);
    });
    return () => {
      subscription.unsubscribe();
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
    };
  }, [watch, props.canEdit, flushDraft]);

  useEffect(() => {
    if (!recipientId) {
      return;
    }
    void queryClient.prefetchQuery({
      queryKey: ["invoice-library-particulars", recipientId, ""],
      staleTime: 5 * 60 * 1000,
      queryFn: async () => {
        const response = await fetch(`/api/recipients/${recipientId}/particulars?search=`);
        const data = (await response.json()) as { items?: ParticularSummary[] };
        if (!response.ok) {
          return [];
        }
        return Array.isArray(data.items) ? data.items : [];
      },
    });
  }, [queryClient, recipientId]);

  const libraryQuery = useQuery({
    queryKey: ["invoice-library-particulars", recipientId, librarySearch],
    enabled: libraryOpen && Boolean(recipientId),
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const response = await fetch(
        `/api/recipients/${recipientId}/particulars?search=${encodeURIComponent(librarySearch)}`,
      );
      const data = (await response.json()) as { items?: ParticularSummary[] };
      if (!response.ok) {
        throw new Error("Loading saved particulars failed");
      }
      return Array.isArray(data.items) ? data.items : [];
    },
  });

  const libraryItems = Array.isArray(libraryQuery.data) ? libraryQuery.data : [];

  const sharedQuery = useQuery({
    queryKey: ["invoice-shared-particulars", sharedSearch],
    enabled: sharedOpen,
    staleTime: 5 * 60 * 1000,
    initialData:
      props.sharedParticulars && sharedSearch.trim() === "" ? props.sharedParticulars : undefined,
    queryFn: async () => {
      const params = new URLSearchParams();
      if (sharedSearch.trim()) params.set("search", sharedSearch.trim());
      const response = await fetch(`/api/particulars?${params.toString()}`);
      const data = (await response.json()) as {
        items?: WorkspaceParticularSummary[];
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error ?? "Loading shared particulars failed");
      }
      return Array.isArray(data.items) ? data.items : [];
    },
  });
  const sharedItems = Array.isArray(sharedQuery.data) ? sharedQuery.data : [];

  function addItemRow() {
    particularsArray.append({
      description: "",
      sacCode: "",
      taxType: "TAXABLE",
      amountRupees: 0,
      ...ratesForGstType(getValues("gstType") ?? "INTRA_STATE"),
    });
  }

  function removeItemRow(index: number) {
    particularsArray.remove(index);
  }

  const moveItemRow = useCallback(
    (from: number, to: number) => {
      particularsArray.move(from, to);
    },
    [particularsArray],
  );

  const toggleExpandItem = useCallback((index: number) => {
    setExpandedItems((prev) => ({ ...prev, [index]: !prev[index] }));
  }, []);

  const requestDeleteParticular = useCallback((index: number) => {
    setPendingDeleteRow({ kind: "particular", index });
  }, []);

  const appendParticularsWithoutBlankDefault = useCallback(
    (incoming: InvoiceParticularFormValue[]) => {
      if (incoming.length === 0) {
        return;
      }
      const currentRows = getValues("particulars") ?? [];
      const nonBlankRows = currentRows.filter((row) => !isBlankParticularRow(row));
      if (nonBlankRows.length !== currentRows.length) {
        particularsArray.replace([...nonBlankRows, ...incoming]);
      } else {
        incoming.forEach((line) => {
          particularsArray.append(line);
        });
      }
    },
    [getValues, particularsArray],
  );

  function addFromLibrary() {
    const selectedLines = libraryItems
      .filter((item) => selectedIds.has(item.id))
      .map((item): InvoiceParticularFormValue => {
        const defaultRupees = item.defaultAmount == null ? 0 : paiseToRupees(item.defaultAmount);
        return {
          libraryId: item.id,
          description: item.description,
          sacCode: item.sacCode,
          taxType: item.defaultTaxType,
          amountRupees: defaultRupees,
          cgstPercent: bpsToPercent(item.defaultCgstRate),
          sgstPercent: bpsToPercent(item.defaultSgstRate),
          igstPercent: bpsToPercent(item.defaultIgstRate),
        };
      });
    appendParticularsWithoutBlankDefault(selectedLines);
    setSelectedIds(new Set());
    setLibraryMode(null);
  }

  function addFromShared() {
    const selectedLines = sharedItems
      .filter((item) => sharedSelectedIds.has(item.id))
      .map(
        (item): InvoiceParticularFormValue => ({
          libraryId: item.id,
          description: item.description,
          sacCode: item.sacCode,
          taxType: item.defaultTaxType,
          amountRupees: 0,
          cgstPercent: bpsToPercent(item.defaultCgstRate),
          sgstPercent: bpsToPercent(item.defaultSgstRate),
          igstPercent: bpsToPercent(item.defaultIgstRate),
        }),
      );
    appendParticularsWithoutBlankDefault(selectedLines);
    setSharedSelectedIds(new Set());
    setLibraryMode(null);
    setMessage("Shared particulars added with blank amounts");
  }

  async function addFromPrevious() {
    if (!recipientId) {
      return;
    }
    const params = new URLSearchParams({ recipientId });
    if (activeInvoiceIdRef.current) params.set("excludeInvoiceId", activeInvoiceIdRef.current);
    const response = await fetch(`/api/invoices/previous?${params}`);
    if (!response.ok) {
      setMessage("No previous invoice found");
      return;
    }
    const data = (await response.json()) as { particulars?: InvoiceParticularFormValue[] };
    if (!data.particulars?.length) {
      setMessage("No previous particulars found");
      return;
    }
    appendParticularsWithoutBlankDefault(data.particulars);
    setMessage("Previous particulars added");
  }

  const saveRowToLibrary = useCallback(
    async (index: number) => {
      const row = getValues(`particulars.${index}`);
      const parsed = invoiceParticularFormSchema.safeParse(row);
      if (!parsed.success) {
        setMessage("Complete this row before saving it to the library");
        return;
      }
      const currentRecipientId = getValues("recipientId");
      const response = await fetch(`/api/recipients/${currentRecipientId}/particulars`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toLibraryParticularInput(currentRecipientId, parsed.data)),
      });
      if (!response.ok) {
        const data = (await response.json()) as { error?: string };
        setMessage(data.error ?? "Could not save particular");
        return;
      }
      queryClient.invalidateQueries({ queryKey: ["particulars", recipientId] });
      queryClient.invalidateQueries({ queryKey: ["invoice-library-particulars", recipientId] });
      setMessage("Saved to recipient library");
    },
    [getValues, queryClient, recipientId],
  );

  const submitAsDraft = handleSubmit(() => flushDraft("manual").catch(() => undefined));

  const openReview = handleSubmit(async () => {
    setReviewing(true);
    setReviewError("");
    try {
      const invoice = await flushDraft("manual");
      if (!invoice) return;
      reviewedValues.current = lastSavedRef.current;
      const response = await fetch(`/api/invoices/${invoice.id}?review=1`, { cache: "no-store" });
      const result = await response.json() as InvoiceReview & { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not load the invoice for review");
      if (result.revision !== invoice.revision) throw new Error("This draft changed in another tab. Reload it before review.");
      setReview(result);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load the invoice for review");
    } finally {
      setReviewing(false);
    }
  });

  async function confirmFinalization() {
    if (!review || finalizing) return;
    const current = invoiceFormSchema.safeParse(getValues());
    if (!current.success || JSON.stringify(current.data) !== reviewedValues.current) {
      setReviewError("Draft edits changed after review. Return to editing and review the saved changes.");
      return;
    }
    setFinalizing(true);
    setReviewError("");
    try {
      const { revision, reviewKey, model } = review;
      const response = await fetch(`/api/invoices/${model.id}/finalize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision, reviewKey }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not finalize this invoice");
      setReview(null);
      setMessage("Invoice finalized");
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      router.replace(`/invoices/${model.id}/edit`);
      router.refresh();
    } catch (error) {
      setReviewError(error instanceof Error ? error.message : "Could not finalize this invoice");
    } finally {
      setFinalizing(false);
    }
  }

  const openPrintView = useCallback(async () => {
    try {
      const saved = await flushDraft("manual");
      if (saved) {
        router.push(`/invoices/${saved.id}/print`);
      } else {
        setMessage("Complete the required fields before opening print preview.");
      }
    } catch {
      // The save mutation already shows the actionable error.
    }
  }, [flushDraft, router]);

  const downloadPdf = useCallback(async () => {
    try {
      const saved = await flushDraft("manual");
      if (!saved) {
        setMessage("Complete the required fields before downloading the PDF.");
        return;
      }
      const response = await fetch(`/api/invoices/${saved.id}/pdf`);
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Downloading the PDF failed.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const filename = (saved.invoiceNumber || saved.id).replace(/[^a-zA-Z0-9-_]/g, "_");
      link.href = url;
      link.download = `invoice-${filename}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Downloading the PDF failed.";
      setSaveError(errorMessage);
      setMessage(errorMessage);
    }
  }, [flushDraft]);

  const shipmentErrors = getShipmentRequirementErrors(watchedValues.shipmentRows ?? []);
  const shipmentConfirmed = detailsConfirmed && shipmentErrors.length === 0;
  const detailsComplete = Boolean(
    recipientId &&
      invoiceDateValue &&
      watchedValues.recipientName?.trim() &&
      watchedValues.placeOfSupplyStateCode &&
      watchedValues.gstType && shipmentErrors.length === 0,
  );
  const draftValidation = useMemo(
    () => invoiceFormSchema.safeParse(watchedValues),
    [watchedValues],
  );
  const missingHighCourtCity = !(props.issuerProfile?.highCourtCity ?? "").trim();
  const printDisabledReason = missingHighCourtCity
    ? "Add High Court city in Company settings before printing or downloading."
    : !shipmentConfirmed
      ? "Confirm Shipment & GST details before printing or downloading."
      : !draftValidation.success
        ? "Complete all required invoice fields before printing or downloading."
        : saveError
          ? `Cannot print or download while saving fails: ${saveError}`
          : saveMutation.isPending
            ? "Saving draft…"
            : null;

  const displayedRecipients = searchTerm ? recipientSearchQuery.data ?? [] : props.recipients;
  const toSelectOption = (recipient: RecipientOption): SelectOption => ({
    value: recipient.id,
    label: recipient.name,
    description: recipient.email || recipient.gstin || `State code ${recipient.stateCode}`,
    leading: (
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-soft-foreground">
        {recipientInitials(recipient.name)}
      </span>
    ),
  });

  const currentStatus = props.initialInvoice?.status ?? "DRAFT";
  const saveStatusText = saveMutation.isPending
    ? "Saving…"
    : saveError
      ? saveError
      : message || (hasUnsavedChanges ? "Unsaved changes" : activeInvoiceId ? "All changes saved" : "Autosave active");

  return (
    <FormProvider {...form}>
      <div className="-m-4 sm:-m-6">
        <div className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex flex-wrap items-center gap-3">
              <Button asChild variant="ghost" size="sm">
                <Link href="/invoices" onClick={() => router.refresh()}>
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Back</span>
                </Link>
              </Button>
              <span aria-hidden="true" className="hidden h-5 w-px bg-border sm:block" />
              <h1 className="font-display text-[22px] font-bold leading-[28px] text-heading">
                {props.pageTitle ?? (props.initialInvoice ? "Edit Invoice" : "New Invoice")}
              </h1>
              <span
                className={cn(
                  "rounded-[6px] px-2 py-0.5 text-[11px] font-semibold",
                  currentStatus === "FINAL"
                    ? "bg-status-final-bg text-status-final"
                    : "bg-status-draft-bg text-status-draft",
                )}
              >
                {currentStatus === "FINAL" ? "Final" : "Draft"}
              </span>
              <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-foreground">
                <span>Show Preview</span>
                <Switch
                  aria-label="Show Preview"
                  checked={previewOpen}
                  onCheckedChange={setPreviewOpen}
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {props.canDelete && activeInvoiceId && (
                <DeleteInvoiceHeaderAction control={control} activeInvoiceId={activeInvoiceId} />
              )}
              <Button
                type="button"
                variant="outline"
                disabled={props.canEdit === false || saveMutation.isPending || reviewing || !!review}
                onClick={() => void submitAsDraft()}
              >
                Save draft
              </Button>
              {props.canFinalize && (
                <Button
                  type="button"
                  disabled={props.canEdit === false || reviewing}
                  onClick={() => void openReview()}
                >
                  {reviewing ? "Opening review…" : "Review invoice"}
                </Button>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-[var(--subtle-surface)] px-4 py-2.5 sm:px-6">
            <p role="status" aria-live="polite" className="text-xs font-medium text-muted-foreground">
              {saveStatusText}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={props.canEdit === false || reviewing || Boolean(printDisabledReason)}
                onClick={() => void openPrintView()}
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Print</span>
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={props.canEdit === false || reviewing || Boolean(printDisabledReason)}
                onClick={() => void downloadPdf()}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download PDF</span>
              </Button>
            </div>
          </div>
          {printDisabledReason && (
            <div
              role="note"
              className="border-t border-border bg-status-partial-bg px-4 py-2 text-xs font-medium text-status-partial sm:px-6"
            >
              {printDisabledReason}
            </div>
          )}
        </div>

        <div
          className={cn(
            "grid gap-5 p-4 sm:p-6",
            previewOpen && props.issuerProfile
              ? "grid-cols-1 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] xl:items-start"
              : "grid-cols-1",
          )}
        >
          <form onSubmit={submitAsDraft} className="flex flex-col">
            <fieldset disabled={props.canEdit === false || reviewing || !!review} className="min-w-0">
              <div className="space-y-5">
                {/* Section 1: Recipient and invoice */}
                <section className="space-y-4 rounded-[12px] border border-border bg-card p-5 shadow-soft sm:p-6">
                  <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-primary-soft font-data text-xs font-semibold text-primary-soft-foreground">
                      01
                    </span>
                    <div>
                      <h2 className="font-display text-[22px] font-bold leading-[28px] text-heading">
                        Recipient and invoice
                      </h2>
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        Choose who you are billing and the invoice date.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="recipientSelect" className="text-xs font-medium text-muted-foreground">
                      Bill to
                    </Label>
                    <Select
                      id="recipientSelect"
                      value={recipientId}
                      onValueChange={(nextId) => {
                        setSelectedSearchRecipient(displayedRecipients.find((item) => item.id === nextId));
                        setValue("recipientId", nextId, { shouldDirty: true, shouldValidate: true });
                        setRecipientSearch("");
                      }}
                      options={displayedRecipients.map(toSelectOption)}
                      selectedOption={selectedRecipient ? toSelectOption(selectedRecipient) : undefined}
                      search={{ value: recipientSearch, onChange: setRecipientSearch }}
                      placeholder="Select recipient"
                    />
                    {recipientSearchQuery.isError && <FieldError message="Could not search recipients" />}
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      name="invoiceNumber"
                      label="Invoice number"
                      placeholder="Assigned at finalization"
                    />

                    <div className="space-y-1.5">
                      <Label
                        htmlFor="invoiceDateTrigger"
                        className="text-xs font-medium text-muted-foreground"
                      >
                        Invoice date
                      </Label>
                      <DatePickerInput
                        id="invoiceDateTrigger"
                        allowClear={false}
                        align="right"
                        value={invoiceDateValue}
                        onChange={(iso) =>
                          setValue("invoiceDate", iso, {
                            shouldDirty: true,
                            shouldValidate: true,
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label
                      htmlFor="recipientAddressDisplay"
                      className="text-xs font-medium text-muted-foreground"
                    >
                      Address
                    </Label>
                    <Input
                      id="recipientAddressDisplay"
                      {...register("recipientAddressOverride")}
                      placeholder={formatAddressString(selectedRecipient) || "Enter a billing address"}
                    />
                  </div>
                </section>

                {/* Section 2: Shipment & GST details */}
                <section className="space-y-4 rounded-[12px] border border-border bg-card p-5 shadow-soft sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-primary-soft font-data text-xs font-semibold text-primary-soft-foreground">
                        02
                      </span>
                      <div>
                        <h2 className="font-display text-[22px] font-bold leading-[28px] text-heading">
                          Shipment &amp; GST details
                        </h2>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                          Enter the shipment details and either a HAWB or MAWB number and date
                          before entering amounts. Zero duty is allowed.
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => shipmentArray.append(emptyShipmentRow())}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add shipment row
                    </Button>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field name="recipientName" label="Recipient name on invoice" />
                    <Field name="recipientGstin" label="Recipient GSTIN" />
                    <Field name="shipper" label="Shipper" />
                    <Field name="placeOfSupplyStateCode" label="Place of supply state code" placeholder="27" />
                    <div className="space-y-1.5">
                      <Label
                        htmlFor="gstType"
                        className="text-xs font-medium text-muted-foreground"
                      >
                        GST type
                      </Label>
                      <select
                        id="gstType"
                        className="flex h-11 w-full rounded-[8px] border border-input bg-card px-3 text-sm text-foreground focus-visible:border-[1.5px] focus-visible:border-ring focus-visible:shadow-glow focus-visible:outline-none"
                        {...register("gstType")}
                      >
                        <option value="INTRA_STATE">Intra-state (CGST + SGST)</option>
                        <option value="INTER_STATE">Inter-state (IGST)</option>
                      </select>
                    </div>
                  </div>

                  <label className="flex items-center gap-2.5 text-sm text-foreground">
                    <input type="checkbox" {...register("gstTypeOverridden")} />
                    <span>Override automatic GST type</span>
                  </label>

                  {shipmentArray.fields.map((field, index) => (
                    <div
                      key={field.fieldId}
                      className="grid gap-3 rounded-[12px] border border-border bg-panel p-4 sm:grid-cols-2"
                    >
                      <Field
                        name={`shipmentRows.${index}.beSbNo`}
                        label={SHIPMENT_FIELD_LABELS.beSbNo}
                      />
                      <Field
                        name={`shipmentRows.${index}.beSbDate`}
                        label={SHIPMENT_FIELD_LABELS.beSbDate}
                        type="date"
                      />
                      <div className="sm:col-span-2">
                        <Field
                          name={`shipmentRows.${index}.description`}
                          label={SHIPMENT_FIELD_LABELS.description}
                        />
                      </div>
                      <Field
                        name={`shipmentRows.${index}.dutyRupees`}
                        label={SHIPMENT_FIELD_LABELS.dutyRupees}
                        type="number"
                        step="0.01"
                        emptyAsNull
                      />
                      <Field
                        name={`shipmentRows.${index}.assessableValueRupees`}
                        label={SHIPMENT_FIELD_LABELS.assessableValueRupees}
                        type="number"
                        step="0.01"
                        emptyAsNull
                      />
                      <Field
                        name={`shipmentRows.${index}.packages`}
                        label={SHIPMENT_FIELD_LABELS.packages}
                        type="number"
                        step="1"
                        emptyAsNull
                      />
                      <Field
                        name={`shipmentRows.${index}.weight`}
                        label={SHIPMENT_FIELD_LABELS.weight}
                        type="number"
                        step="0.001"
                        emptyAsNull
                      />
                      <Field
                        name={`shipmentRows.${index}.hawbNo`}
                        label={SHIPMENT_FIELD_LABELS.hawbNo}
                      />
                      <Field
                        name={`shipmentRows.${index}.hawbDate`}
                        label={SHIPMENT_FIELD_LABELS.hawbDate}
                        type="date"
                      />
                      <Field
                        name={`shipmentRows.${index}.mawbNo`}
                        label={SHIPMENT_FIELD_LABELS.mawbNo}
                      />
                      <Field
                        name={`shipmentRows.${index}.mawbDate`}
                        label={SHIPMENT_FIELD_LABELS.mawbDate}
                        type="date"
                      />
                      <div className="flex gap-2 sm:col-span-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => shipmentArray.move(index, index - 1)}
                          disabled={index === 0}
                        >
                          Up
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => shipmentArray.move(index, index + 1)}
                          disabled={index === shipmentArray.fields.length - 1}
                        >
                          Down
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          onClick={() => setPendingDeleteRow({ kind: "shipment", index })}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Remove</span>
                        </Button>
                      </div>
                    </div>
                  ))}

                  {shipmentErrors.length > 0 && (
                    <p className="text-sm text-destructive" role="status">
                      {shipmentErrors.join(" ")}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-border bg-panel px-3 py-2.5">
                    {shipmentConfirmed ? (
                      <p className="flex items-center gap-2 text-sm font-medium text-status-paid">
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        Shipment &amp; GST details confirmed.
                      </p>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        Confirm shipment and GST details to enter amounts.
                      </p>
                    )}
                    {!shipmentConfirmed && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={!detailsComplete}
                        onClick={() => setDetailsConfirmed(true)}
                      >
                        Continue to particulars
                      </Button>
                    )}
                  </div>
                </section>

                {/* Section 3: Shared particulars and items */}
                <section className="space-y-4 rounded-[12px] border border-border bg-card p-5 shadow-soft sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-primary-soft font-data text-xs font-semibold text-primary-soft-foreground">
                        03
                      </span>
                      <div>
                        <h2 className="font-display text-[22px] font-bold leading-[28px] text-heading">
                          Particulars
                        </h2>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                          Add lines from shared particulars or recipient choices, then enter
                          amounts for this invoice.
                        </p>
                      </div>
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={addItemRow}>
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add Item
                    </Button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setLibraryMode((mode) => (mode === "shared" ? null : "shared"))
                      }
                    >
                      Shared particulars
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setLibraryMode((mode) => (mode === "recipient" ? null : "recipient"))
                      }
                    >
                      Saved particulars
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!recipientId}
                      onClick={() => void addFromPrevious()}
                    >
                      Use previous
                    </Button>
                  </div>

                  {!shipmentConfirmed && (
                    <p className="rounded-[8px] border border-border bg-status-partial-bg px-3 py-2 text-xs font-medium text-status-partial">
                      Amounts are locked until you confirm Shipment &amp; GST details above.
                    </p>
                  )}

                  {sharedOpen && (
                    <div className="space-y-3 rounded-[12px] border border-border bg-panel p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Input
                          className="h-10 max-w-xs"
                          aria-label="Search shared particulars"
                          placeholder="Search shared particulars or SAC"
                          value={sharedSearch}
                          onChange={(event) => setSharedSearch(event.target.value)}
                        />
                        <Button
                          type="button"
                          size="sm"
                          onClick={addFromShared}
                          disabled={sharedSelectedIds.size === 0 || !shipmentConfirmed}
                        >
                          Add selected ({sharedSelectedIds.size})
                        </Button>
                      </div>
                      {sharedQuery.isError && (
                        <FieldError
                          message={
                            sharedQuery.error instanceof Error
                              ? sharedQuery.error.message
                              : "Loading shared particulars failed"
                          }
                        />
                      )}
                      <div className="overflow-x-auto rounded-[8px] border border-border bg-card">
                        <table className="w-full text-xs">
                          <thead className="bg-panel text-left text-muted-foreground">
                            <tr>
                              <th className="w-8 px-3 py-2">
                                <input
                                  type="checkbox"
                                  aria-label="Select all shared particulars"
                                  checked={
                                    sharedItems.length > 0 &&
                                    sharedItems.every((item) => sharedSelectedIds.has(item.id))
                                  }
                                  onChange={(event) => {
                                    if (event.target.checked) {
                                      setSharedSelectedIds(new Set(sharedItems.map((item) => item.id)));
                                    } else {
                                      setSharedSelectedIds(new Set());
                                    }
                                  }}
                                />
                              </th>
                              <th className="px-2.5 py-2 font-semibold">#</th>
                              <th className="px-2.5 py-2 font-semibold">Description</th>
                              <th className="px-2.5 py-2 font-semibold">SAC</th>
                              <th className="px-2.5 py-2 font-semibold">Tax</th>
                              <th className="px-2.5 py-2 font-semibold">Default rates</th>
                            </tr>
                          </thead>
                          <tbody>
                            {!sharedQuery.isPending && sharedItems.length === 0 && (
                              <tr>
                                <td colSpan={6} className="px-3 py-5 text-center text-muted-foreground">
                                  No shared particulars yet. Add them in{" "}
                                  <Link href="/particulars" className="font-medium text-primary underline">
                                    Particulars
                                  </Link>
                                  .
                                </td>
                              </tr>
                            )}
                            {sharedItems.map((item, index) => {
                              const checked = sharedSelectedIds.has(item.id);
                              const toggle = (nextChecked: boolean) => {
                                const next = new Set(sharedSelectedIds);
                                if (nextChecked) next.add(item.id);
                                else next.delete(item.id);
                                setSharedSelectedIds(next);
                              };
                              return (
                                <tr
                                  key={item.id}
                                  onClick={() => toggle(!checked)}
                                  className="cursor-pointer border-t border-border transition-colors hover:bg-[var(--table-hover)]"
                                >
                                  <td className="px-3 py-2" onClick={(event) => event.stopPropagation()}>
                                    <input
                                      type="checkbox"
                                      aria-label={`Select ${item.description}`}
                                      checked={checked}
                                      onChange={(event) => toggle(event.target.checked)}
                                    />
                                  </td>
                                  <td className="px-2.5 py-2 font-data text-muted-foreground">{index + 1}</td>
                                  <td className="px-2.5 py-2 font-medium text-heading">
                                    {item.description}
                                  </td>
                                  <td className="px-2.5 py-2 font-data">{item.sacCode || "—"}</td>
                                  <td className="px-2.5 py-2">
                                    {item.defaultTaxType === "TAXABLE" ? "Taxable" : "Non-taxable"}
                                  </td>
                                  <td className="px-2.5 py-2 font-data">
                                    {item.defaultTaxType === "TAXABLE"
                                      ? `${bpsToPercent(item.defaultCgstRate)}% + ${bpsToPercent(item.defaultSgstRate)}% / ${bpsToPercent(item.defaultIgstRate)}%`
                                      : "—"}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {libraryOpen && (
                    <div className="space-y-3 rounded-[12px] border border-border bg-panel p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Input
                          className="h-10 max-w-xs"
                          placeholder="Search description or SAC code"
                          aria-label="Search saved particulars"
                          value={librarySearch}
                          onChange={(event) => setLibrarySearch(event.target.value)}
                        />
                        <Button
                          type="button"
                          size="sm"
                          onClick={addFromLibrary}
                          disabled={selectedIds.size === 0 || !shipmentConfirmed}
                        >
                          Add selected ({selectedIds.size})
                        </Button>
                      </div>
                      {!recipientId && (
                        <p className="text-xs text-muted-foreground">
                          Select a recipient to load recipient-specific choices.
                        </p>
                      )}
                      <div className="overflow-x-auto rounded-[8px] border border-border bg-card">
                        <table className="w-full text-xs">
                          <thead className="bg-panel text-left text-muted-foreground">
                            <tr>
                              <th className="w-8 px-3 py-2">
                                <input
                                  type="checkbox"
                                  aria-label="Select all saved particulars"
                                  checked={
                                    libraryItems.length > 0 &&
                                    libraryItems.every((item) => selectedIds.has(item.id))
                                  }
                                  onChange={(event) => {
                                    if (event.target.checked) {
                                      setSelectedIds(new Set(libraryItems.map((item) => item.id)));
                                    } else {
                                      setSelectedIds(new Set());
                                    }
                                  }}
                                />
                              </th>
                              <th className="px-2.5 py-2 font-medium">#</th>
                              <th className="px-2.5 py-2 font-medium">Description</th>
                              <th className="px-2.5 py-2 font-medium">SAC</th>
                              <th className="px-2.5 py-2 font-medium">Tax</th>
                              <th className="px-2.5 py-2 font-medium">Default</th>
                              <th className="px-2.5 py-2 font-medium">Rates</th>
                            </tr>
                          </thead>
                          <tbody>
                            {!libraryQuery.isPending && libraryItems.length === 0 && (
                              <tr>
                                <td colSpan={7} className="px-3 py-5 text-center text-muted-foreground">
                                  No saved particulars yet.
                                </td>
                              </tr>
                            )}
                            {libraryItems.map((item, index) => {
                              const checked = selectedIds.has(item.id);
                              const toggle = (nextChecked: boolean) => {
                                const next = new Set(selectedIds);
                                if (nextChecked) next.add(item.id);
                                else next.delete(item.id);
                                setSelectedIds(next);
                              };
                              return (
                                <tr
                                  key={item.id}
                                  onClick={() => toggle(!checked)}
                                  className="cursor-pointer border-t border-border transition-colors hover:bg-muted/50"
                                >
                                  <td className="px-3 py-2" onClick={(event) => event.stopPropagation()}>
                                    <input
                                      type="checkbox"
                                      aria-label={`Select ${item.description}`}
                                      checked={checked}
                                      onChange={(event) => toggle(event.target.checked)}
                                    />
                                  </td>
                                  <td className="px-2.5 py-2 text-muted-foreground">{index + 1}</td>
                                  <td className="px-2.5 py-2 font-medium text-heading">
                                    {item.description}
                                  </td>
                                  <td className="px-2.5 py-2">{item.sacCode || "-"}</td>
                                  <td className="px-2.5 py-2">
                                    {item.defaultTaxType.replace("_", " ")}
                                  </td>
                                  <td className="px-2.5 py-2">
                                    {item.defaultAmount == null
                                      ? "-"
                                      : formatINR(item.defaultAmount)}
                                  </td>
                                  <td className="px-2.5 py-2">
                                    {item.defaultTaxType === "TAXABLE"
                                      ? `${bpsToPercent(item.defaultCgstRate)}% + ${bpsToPercent(item.defaultSgstRate)}% / ${bpsToPercent(item.defaultIgstRate)}%`
                                      : "-"}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  <div className="space-y-3">
                    {particularsArray.fields.map((field, index) => (
                      <ParticularItemRow
                        key={field.fieldId}
                        index={index}
                        expanded={Boolean(expandedItems[index])}
                        canMoveDown={index < particularsArray.fields.length - 1}
                        canRemove={particularsArray.fields.length > 1}
                        amountsUnlocked={shipmentConfirmed}
                        onToggleExpand={toggleExpandItem}
                        onSaveToLibrary={saveRowToLibrary}
                        onMoveRow={moveItemRow}
                        onRequestDelete={requestDeleteParticular}
                      />
                    ))}
                  </div>
                </section>

                {/* Section 4: Optional advance */}
                <section className="space-y-4 rounded-[12px] border border-border bg-card p-5 shadow-soft sm:p-6">
                  <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-primary-soft font-data text-xs font-semibold text-primary-soft-foreground">
                      04
                    </span>
                    <div>
                      <h2 className="font-display text-[22px] font-bold leading-[28px] text-heading">
                        Advance payment
                      </h2>
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        Optional. Record any advance already paid to show the balance due.
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      name="advancePaidRupees"
                      label="Advance paid (Rs)"
                      type="number"
                      step="0.01"
                    />
                    <InvoiceTotalsSummary control={control} />
                  </div>
                </section>

                {/* Section 5: Jurisdiction and terms */}
                <section className="space-y-4 rounded-[12px] border border-border bg-card p-5 shadow-soft sm:p-6">
                  <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-primary-soft font-data text-xs font-semibold text-primary-soft-foreground">
                      05
                    </span>
                    <div>
                      <h2 className="font-display text-[22px] font-bold leading-[28px] text-heading">
                        Jurisdiction &amp; terms
                      </h2>
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        The jurisdiction sentence is fixed from Company settings. Add any extra
                        terms below.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-[8px] border border-border bg-panel px-3 py-2.5">
                    <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                      Jurisdiction sentence
                    </p>
                    {missingHighCourtCity ? (
                      <p className="mt-1 text-sm font-medium text-status-unpaid">
                        Add High Court city in{" "}
                        <Link href="/settings/company" className="underline">
                          Company settings
                        </Link>{" "}
                        to set the jurisdiction sentence.
                      </p>
                    ) : (
                      <p className="mt-1 text-sm font-medium text-heading">
                        {jurisdictionSentence(props.issuerProfile?.highCourtCity)}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="terms" className="text-xs font-medium text-muted-foreground">
                      Additional terms
                    </Label>
                    <textarea
                      id="terms"
                      rows={3}
                      className="flex w-full rounded-[8px] border border-input bg-card px-3.5 py-3 text-sm text-foreground transition-all duration-150 placeholder:text-placeholder focus-visible:border-[1.5px] focus-visible:border-ring focus-visible:shadow-glow focus-visible:outline-none"
                      {...register("terms")}
                    />
                  </div>
                </section>

                {/* Section 6: Signature */}
                <section className="space-y-4 rounded-[12px] border border-border bg-card p-5 shadow-soft sm:p-6">
                  <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-primary-soft font-data text-xs font-semibold text-primary-soft-foreground">
                      06
                    </span>
                    <div>
                      <h2 className="font-display text-[22px] font-bold leading-[28px] text-heading">
                        Signature
                      </h2>
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        Optional authorised signature on print and PDF.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <span className="text-sm font-medium text-foreground">
                      Include authorised signature on print/PDF
                    </span>
                    <Switch
                      aria-label="Include authorised signature"
                      checked={Boolean(signatureEnabled)}
                      onCheckedChange={(checked) =>
                        setValue("signatureEnabled", checked, { shouldDirty: true })
                      }
                    />
                  </div>

                  {Object.keys(formState.errors).length > 0 && (
                    <FieldError message="Check the highlighted fields" className="text-sm" />
                  )}
                </section>
              </div>
            </fieldset>
          </form>

          {previewOpen && props.issuerProfile && (
            <div className="xl:sticky xl:top-[7.5rem]">
              <InvoicePreviewPane
                control={control}
                defaultValues={defaults}
                activeInvoiceId={activeInvoiceId}
                selectedRecipient={selectedRecipient}
                issuerStateCode={props.issuerStateCode}
                issuerProfile={props.issuerProfile}
                defaultTerms={props.defaultTerms}
                initialInvoice={props.initialInvoice}
                isSaving={saveMutation.isPending || reviewing || !!review}
                disabledReason={printDisabledReason}
                onOpenFullPreview={() => void openPrintView()}
              />
            </div>
          )}
        </div>
      </div>

      {/* Row removal confirmation modal */}
      {Boolean(pendingDeleteRow) && (
        <LazyDialog
          open={Boolean(pendingDeleteRow)}
          onOpenChange={(open) => !open && setPendingDeleteRow(null)}
        >
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-status-unpaid-bg text-status-unpaid">
                <AlertCircle className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-lg font-semibold text-heading">
                  Remove {pendingDeleteRow?.kind === "shipment" ? "shipment row" : "item"}?
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  This row will be removed from the current invoice.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setPendingDeleteRow(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  if (pendingDeleteRow?.kind === "particular") {
                    removeItemRow(pendingDeleteRow.index);
                  } else if (pendingDeleteRow?.kind === "shipment") {
                    shipmentArray.remove(pendingDeleteRow.index);
                  }
                  setPendingDeleteRow(null);
                }}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Confirm remove</span>
              </Button>
            </div>
          </div>
        </LazyDialog>
      )}

      {review && (
        <LazyDialog
          open
          onOpenChange={(open) => {
            if (!open && !finalizing) setReview(null);
          }}
          className="max-w-4xl space-y-3"
        >
          <h2 className="pr-10 font-display text-[22px] font-bold leading-[28px] text-heading">
            Review invoice
          </h2>
          <p className="text-sm text-muted-foreground">
            Check the saved invoice. Finalizing locks the details for printing and payment.
          </p>
          <div
            tabIndex={0}
            aria-label="Saved invoice preview"
            className="max-h-[55vh] overflow-auto rounded-[8px] border border-border"
          >
            <InvoiceDocument model={review.model} preview />
          </div>
          {reviewError && (
            <p role="alert" className="text-sm text-destructive">
              {reviewError}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={finalizing} onClick={() => setReview(null)}>
              Back to editing
            </Button>
            <Button type="button" disabled={finalizing} onClick={() => void confirmFinalization()}>
              {finalizing ? "Finalizing…" : "Finalize invoice"}
            </Button>
          </div>
        </LazyDialog>
      )}
    </FormProvider>
  );
}
