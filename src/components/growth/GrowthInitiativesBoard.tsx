import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronDown,
  CircleDot,
  Clock3,
  Edit2,
  Flame,
  Loader2,
  Plus,
  Rocket,
  Search,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { sortAlphabetically } from "@/utils/sort";
import { getTodayIST } from "@/utils/dateUtils";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { GrowthInitiative, Profile } from "@/types";

export type InitiativeStage = "todo" | "in_progress" | "complete";
export type InitiativePriority = "high" | "medium" | "low";
export type TeamProfileOption = Pick<Profile, "id" | "full_name">;

type FormState = {
  title: string;
  startDate: string | null;
  dueDate: string | null;
  statusNote: string;
  stage: InitiativeStage;
  assigneeIds: string[];
  priority: InitiativePriority;
};

type ParsedRowMeta = {
  statusNote: string;
  startDate: string | null;
  dueDate: string | null;
  stage: InitiativeStage;
  priority: InitiativePriority;
  assigneeIds: string[];
};

const GI_META_REGEX = /\n?<!--gi:(\{[\s\S]*?\})-->\s*$/;

const EMPTY_FORM: FormState = {
  title: "",
  startDate: null,
  dueDate: null,
  statusNote: "",
  stage: "todo",
  assigneeIds: [],
  priority: "medium",
};

const STAGE_OPTIONS: { value: InitiativeStage; label: string; pillClass: string; order: number }[] = [
  {
    value: "todo",
    label: "To Do",
    pillClass: "border-red-200 bg-red-100 text-red-800 hover:bg-red-100/90",
    order: 1,
  },
  {
    value: "in_progress",
    label: "In Progress",
    pillClass: "border-amber-200 bg-amber-100 text-amber-900 hover:bg-amber-100/90",
    order: 0,
  },
  {
    value: "complete",
    label: "Complete",
    pillClass: "border-emerald-200 bg-emerald-100 text-emerald-800 hover:bg-emerald-100/90",
    order: 2,
  },
];

const PRIORITY_OPTIONS: { value: InitiativePriority; label: string; pillClass: string; order: number }[] = [
  {
    value: "high",
    label: "High",
    pillClass: "border-red-200 bg-red-50 text-red-700 hover:bg-red-50/90",
    order: 0,
  },
  {
    value: "medium",
    label: "Medium",
    pillClass: "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-50/90",
    order: 1,
  },
  {
    value: "low",
    label: "Low",
    pillClass: "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-50/90",
    order: 2,
  },
];

const ASSIGNEE_PALETTES = [
  "border-emerald-200 bg-emerald-50 text-emerald-800",
  "border-purple-200 bg-purple-50 text-purple-800",
  "border-sky-200 bg-sky-50 text-sky-800",
  "border-teal-200 bg-teal-50 text-teal-800",
  "border-rose-200 bg-rose-50 text-rose-800",
  "border-indigo-200 bg-indigo-50 text-indigo-800",
  "border-amber-200 bg-amber-50 text-amber-800",
];

function normalizeStage(value: string | null | undefined): InitiativeStage {
  const normalized = (value || "").trim().toLowerCase();
  if (normalized === "complete" || normalized === "completed" || normalized === "done") return "complete";
  if (normalized === "in_progress" || normalized === "in progress" || normalized === "active") return "in_progress";
  return "todo";
}

function normalizePriority(value: string | null | undefined): InitiativePriority {
  const normalized = (value || "").trim().toLowerCase();
  if (normalized === "high" || normalized === "p0" || normalized === "p1") return "high";
  if (normalized === "low" || normalized === "p3") return "low";
  return "medium";
}

function getStageMeta(value: InitiativeStage) {
  return STAGE_OPTIONS.find((item) => item.value === value) || STAGE_OPTIONS[0];
}

function getPriorityMeta(value: InitiativePriority) {
  return PRIORITY_OPTIONS.find((item) => item.value === value) || PRIORITY_OPTIONS[1];
}

function getAssigneeBadgeClass(name: string | null | undefined) {
  if (!name) return "border-border bg-muted/40 text-muted-foreground";
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return ASSIGNEE_PALETTES[hash % ASSIGNEE_PALETTES.length];
}

function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function fromDateKey(value: string | null | undefined): Date | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  return new Date(`${value}T00:00:00`);
}

function formatDateLabel(value: string | null | undefined): string {
  if (!value) return "";
  const parsed = fromDateKey(value);
  if (!parsed) return value;
  return parsed.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function parseLegacyDates(raw: string | null | undefined): { startDate: string | null; dueDate: string | null } {
  if (!raw) return { startDate: null, dueDate: null };
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return {
        startDate: typeof parsed.startDate === "string" && parsed.startDate ? parsed.startDate : null,
        dueDate: typeof parsed.dueDate === "string" && parsed.dueDate ? parsed.dueDate : null,
      };
    }
  } catch {
    // Ignore non-JSON values
  }
  return { startDate: null, dueDate: null };
}

function parseLegacyAssignees(row: Pick<GrowthInitiative, "category" | "owner_id">): string[] {
  const ids: string[] = [];
  if (row.category) {
    try {
      const parsed = JSON.parse(row.category);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === "string" && item && !ids.includes(item)) ids.push(item);
        }
      }
    } catch {
      // Ignore non-JSON category values
    }
  }
  if (ids.length === 0 && row.owner_id) ids.push(row.owner_id);
  return ids;
}

// Pack metadata inside description via a hidden marker so Postgres CHECK constraints
// on legacy columns (category / estimated_effort / status / estimated_impact) never block saves.
function parseInitiativeMeta(row: GrowthInitiative): ParsedRowMeta {
  const rawDesc = row.description || "";
  const match = rawDesc.match(GI_META_REGEX);
  const cleanNote = match ? rawDesc.slice(0, match.index).trimEnd() : rawDesc;

  if (match) {
    try {
      const meta = JSON.parse(match[1]);
      const metaAssignees: string[] = Array.isArray(meta.a)
        ? Array.from(new Set<string>(meta.a.filter((v: unknown): v is string => typeof v === "string" && Boolean(v))))
        : [];
      return {
        statusNote: cleanNote,
        startDate: typeof meta.s === "string" && meta.s ? meta.s : null,
        dueDate: typeof meta.d === "string" && meta.d ? meta.d : null,
        stage: normalizeStage(typeof meta.st === "string" ? meta.st : row.status),
        priority: normalizePriority(typeof meta.p === "string" ? meta.p : row.estimated_impact),
        assigneeIds: metaAssignees.length > 0 ? metaAssignees : row.owner_id ? [row.owner_id] : [],
      };
    } catch {
      // Fall through to legacy fields
    }
  }

  const legacyDates = parseLegacyDates(row.estimated_effort);
  return {
    statusNote: cleanNote,
    startDate: legacyDates.startDate,
    dueDate: legacyDates.dueDate,
    stage: normalizeStage(row.status),
    priority: normalizePriority(row.estimated_impact),
    assigneeIds: parseLegacyAssignees(row),
  };
}

function encodeInitiativeDescription(meta: ParsedRowMeta): string | null {
  const payload = JSON.stringify({
    s: meta.startDate || null,
    d: meta.dueDate || null,
    st: meta.stage,
    p: meta.priority,
    a: Array.from(new Set(meta.assigneeIds.filter(Boolean))),
  });
  const note = meta.statusNote.trim();
  return note ? `${note}\n<!--gi:${payload}-->` : `<!--gi:${payload}-->`;
}

function DatePickerCell({
  value,
  onChange,
  placeholder = "Select date",
  overdue = false,
  className,
}: {
  value: string | null;
  onChange: (next: string | null) => void;
  placeholder?: string;
  overdue?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const selectedDate = fromDateKey(value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className={cn(
            "h-8 w-full justify-start gap-1.5 px-2.5 text-left text-xs font-medium shadow-none",
            !value && "text-muted-foreground",
            overdue && "border-red-200 bg-red-50/70 font-bold text-red-700 hover:bg-red-50",
            className,
          )}
        >
          <CalendarIcon className={cn("h-3.5 w-3.5 shrink-0", overdue ? "text-red-600" : "text-muted-foreground")} />
          <span className="truncate">{value ? formatDateLabel(value) : placeholder}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selectedDate}
          onSelect={(date) => {
            onChange(date ? toDateKey(date) : null);
            setOpen(false);
          }}
          initialFocus
        />
        {value && (
          <div className="border-t p-2 text-right">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
            >
              <X className="mr-1 h-3 w-3" /> Clear date
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function StatusCalendarInput({
  value,
  onChange,
  onCommit,
  onCancel,
  placeholder = "e.g. 22 Dec 2026 or update",
  autoFocus = false,
}: {
  value: string;
  onChange: (next: string) => void;
  onCommit?: (nextOverride?: string) => void;
  onCancel?: () => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const [calOpen, setCalOpen] = useState(false);

  return (
    <div className="relative flex items-center">
      <Input
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => {
          if (!calOpen) onCommit?.();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") onCommit?.();
          if (e.key === "Escape") onCancel?.();
        }}
        placeholder={placeholder}
        className="h-8 bg-background pr-8 text-xs"
      />
      <Popover open={calOpen} onOpenChange={setCalOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            title="Pick date from calendar"
            aria-label="Pick status date from calendar"
            onMouseDown={(e) => e.preventDefault()}
            className="absolute right-1.5 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <CalendarIcon className="h-3.5 w-3.5" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            onSelect={(date) => {
              if (!date) return;
              const formatted = formatDateLabel(toDateKey(date));
              onChange(formatted);
              setCalOpen(false);
              onCommit?.(formatted);
            }}
            initialFocus
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}

function MultiAssigneePicker({
  selectedIds,
  profiles,
  profileNameMap,
  onChange,
  fullWidth = false,
}: {
  selectedIds: string[];
  profiles: TeamProfileOption[];
  profileNameMap: Map<string, string>;
  onChange: (nextIds: string[]) => void;
  fullWidth?: boolean;
}) {
  const [open, setOpen] = useState(false);

  const toggleId = (id: string) => {
    const next = selectedIds.includes(id)
      ? selectedIds.filter((item) => item !== id)
      : [...selectedIds, id];
    onChange(next);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-expanded={open}
          className={cn(
            "flex min-h-8 items-center justify-between gap-1.5 rounded-lg border bg-background px-2 py-1 text-left text-xs transition-colors hover:bg-muted/40",
            fullWidth ? "w-full" : "w-[210px]",
          )}
        >
          <div className="flex flex-1 flex-wrap items-center gap-1">
            {selectedIds.length === 0 ? (
              <span className="flex items-center gap-1 text-muted-foreground">
                <UserRound className="h-3 w-3 opacity-70" />
                Unassigned
              </span>
            ) : (
              selectedIds.map((id) => {
                const name = profileNameMap.get(id) || "Unknown";
                return (
                  <span
                    key={id}
                    className={cn(
                      "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-none",
                      getAssigneeBadgeClass(name),
                    )}
                  >
                    {name}
                  </span>
                );
              })
            )}
          </div>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-60 p-2" align="start">
        <div className="mb-1.5 flex items-center justify-between px-1">
          <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
            Select Assignees ({selectedIds.length})
          </span>
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-[11px] font-semibold text-muted-foreground hover:text-foreground"
            >
              Clear
            </button>
          )}
        </div>
        <div className="max-h-60 space-y-0.5 overflow-y-auto">
          {profiles.map((profile) => {
            const checked = selectedIds.includes(profile.id);
            return (
              <label
                key={profile.id}
                className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-muted"
              >
                <Checkbox
                  checked={checked}
                  onCheckedChange={() => toggleId(profile.id)}
                />
                <span className="flex-1 truncate font-medium">{profile.full_name}</span>
              </label>
            );
          })}
          {profiles.length === 0 && (
            <p className="px-2 py-3 text-center text-xs text-muted-foreground">No team members found.</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function SummaryStat({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: number;
  icon: typeof Rocket;
  tone: string;
}) {
  return (
    <Card className="border-border/60 shadow-sm">
      <CardContent className="flex items-center gap-3 p-4">
        <div className={cn("flex h-10 w-10 items-center justify-center rounded-xl", tone)}>
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <div className="text-2xl font-black leading-none">{value}</div>
          <div className="mt-1 text-[10px] font-black uppercase tracking-widest text-muted-foreground">{label}</div>
        </div>
      </CardContent>
    </Card>
  );
}

export function GrowthInitiativesBoard({
  compact = false,
  externalProfiles,
}: {
  compact?: boolean;
  externalProfiles?: Profile[];
}) {
  const { user } = useAuth();
  const [items, setItems] = useState<GrowthInitiative[]>([]);
  const [profiles, setProfiles] = useState<TeamProfileOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingIds, setSavingIds] = useState<Set<string>>(new Set());

  // Inline quick-add row toggle + state
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickForm, setQuickForm] = useState<FormState>(EMPTY_FORM);
  const [creating, setCreating] = useState(false);

  // Full edit/create modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<GrowthInitiative | null>(null);
  const [modalForm, setModalForm] = useState<FormState>(EMPTY_FORM);

  // Inline text cell editing state
  const [editingCell, setEditingCell] = useState<{ id: string; field: "title" | "description" } | null>(null);
  const [cellDraft, setCellDraft] = useState("");

  // Filters
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState<string>("all");
  const [assigneeFilter, setAssigneeFilter] = useState<string>("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");

  const todayIST = useMemo(() => getTodayIST(), []);

  const fetchInitiativesAndProfiles = async () => {
    setLoading(true);
    try {
      const initiativesPromise = supabase
        .from("growth_initiatives")
        .select("*")
        .order("created_at", { ascending: false });

      const profilesPromise = externalProfiles
        ? Promise.resolve({ data: externalProfiles, error: null })
        : supabase.from("profiles").select("id, full_name, department, disabled");

      const [{ data: initiativesData, error: initiativesError }, { data: profilesData, error: profilesError }] =
        await Promise.all([initiativesPromise, profilesPromise]);

      if (initiativesError) throw initiativesError;
      if (profilesError) throw profilesError;

      setItems((initiativesData || []) as GrowthInitiative[]);
      const internalProfiles = (profilesData || [])
        .filter((profile) => profile.department !== "client" && !profile.disabled && profile.full_name)
        .map((profile) => ({ id: profile.id, full_name: profile.full_name }));
      setProfiles(sortAlphabetically(internalProfiles, (profile) => profile.full_name));
    } catch (error: any) {
      toast.error("Could not load growth initiatives: " + error.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInitiativesAndProfiles();
  }, []);

  useEffect(() => {
    if (!externalProfiles) return;
    const internalProfiles = externalProfiles
      .filter((profile) => profile.department !== "client" && !profile.disabled && profile.full_name)
      .map((profile) => ({ id: profile.id, full_name: profile.full_name }));
    setProfiles(sortAlphabetically(internalProfiles, (profile) => profile.full_name));
  }, [externalProfiles]);

  const profileNameMap = useMemo(() => {
    const map = new Map<string, string>();
    profiles.forEach((profile) => {
      if (profile.full_name) map.set(profile.id, profile.full_name);
    });
    return map;
  }, [profiles]);

  const parsedItems = useMemo(
    () => items.map((item) => ({ item, meta: parseInitiativeMeta(item) })),
    [items],
  );

  const counts = useMemo(() => {
    let todo = 0;
    let inProgress = 0;
    let complete = 0;
    let highPriority = 0;
    for (const { meta } of parsedItems) {
      if (meta.stage === "todo") todo += 1;
      else if (meta.stage === "in_progress") inProgress += 1;
      else complete += 1;
      if (meta.stage !== "complete" && meta.priority === "high") {
        highPriority += 1;
      }
    }
    return { total: items.length, todo, inProgress, complete, highPriority };
  }, [items.length, parsedItems]);

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return parsedItems
      .filter(({ item, meta }) => {
        const ownerNames = meta.assigneeIds.map((id) => profileNameMap.get(id) || "").join(" ");

        if (stageFilter !== "all" && meta.stage !== stageFilter) return false;
        if (priorityFilter !== "all" && meta.priority !== priorityFilter) return false;
        if (assigneeFilter === "unassigned" && meta.assigneeIds.length > 0) return false;
        if (
          assigneeFilter !== "all" &&
          assigneeFilter !== "unassigned" &&
          !meta.assigneeIds.includes(assigneeFilter)
        ) {
          return false;
        }
        if (
          query &&
          !`${item.title} ${meta.statusNote} ${ownerNames}`.toLowerCase().includes(query)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const stageOrderDiff = getStageMeta(a.meta.stage).order - getStageMeta(b.meta.stage).order;
        if (stageOrderDiff !== 0) return stageOrderDiff;
        const priorityOrderDiff =
          getPriorityMeta(a.meta.priority).order - getPriorityMeta(b.meta.priority).order;
        if (priorityOrderDiff !== 0) return priorityOrderDiff;
        return (b.item.created_at || "").localeCompare(a.item.created_at || "");
      });
  }, [assigneeFilter, parsedItems, priorityFilter, profileNameMap, search, stageFilter]);

  const updateRowMeta = async (
    item: GrowthInitiative,
    updates: Partial<ParsedRowMeta> & { title?: string },
    successMessage?: string,
  ) => {
    const currentMeta = parseInitiativeMeta(item);
    const nextMeta: ParsedRowMeta = {
      statusNote: updates.statusNote !== undefined ? updates.statusNote : currentMeta.statusNote,
      startDate: updates.startDate !== undefined ? updates.startDate : currentMeta.startDate,
      dueDate: updates.dueDate !== undefined ? updates.dueDate : currentMeta.dueDate,
      stage: updates.stage !== undefined ? updates.stage : currentMeta.stage,
      priority: updates.priority !== undefined ? updates.priority : currentMeta.priority,
      assigneeIds: updates.assigneeIds !== undefined ? updates.assigneeIds : currentMeta.assigneeIds,
    };

    const timestamp = new Date().toISOString();
    const dbPatch = {
      ...(updates.title !== undefined ? { title: updates.title } : {}),
      description: encodeInitiativeDescription(nextMeta),
      owner_id: nextMeta.assigneeIds[0] ?? null,
      updated_at: timestamp,
    };

    setSavingIds((current) => new Set(current).add(item.id));
    setItems((current) =>
      current.map((row) => (row.id === item.id ? { ...row, ...dbPatch } : row)),
    );

    const { error } = await supabase
      .from("growth_initiatives")
      .update(dbPatch)
      .eq("id", item.id);

    setSavingIds((current) => {
      const next = new Set(current);
      next.delete(item.id);
      return next;
    });

    if (error) {
      setItems((current) => current.map((row) => (row.id === item.id ? item : row)));
      toast.error("Could not update initiative: " + error.message);
      return;
    }

    if (successMessage) toast.success(successMessage);
  };

  const createInitiative = async (form: FormState) => {
    const trimmedTitle = form.title.trim();
    if (!trimmedTitle) {
      toast.error("Please enter an initiative name.");
      return false;
    }

    const cleanAssignees = Array.from(new Set(form.assigneeIds.filter(Boolean)));
    const description = encodeInitiativeDescription({
      statusNote: form.statusNote,
      startDate: form.startDate,
      dueDate: form.dueDate,
      stage: form.stage,
      priority: form.priority,
      assigneeIds: cleanAssignees,
    });

    setCreating(true);
    const { data, error } = await supabase
      .from("growth_initiatives")
      .insert({
        title: trimmedTitle,
        description,
        owner_id: cleanAssignees[0] ?? null,
        created_by: user?.id || null,
      })
      .select("*")
      .single();
    setCreating(false);

    if (error) {
      toast.error("Could not add initiative: " + error.message);
      return false;
    }

    if (data) {
      setItems((current) => [data as GrowthInitiative, ...current]);
    } else {
      await fetchInitiativesAndProfiles();
    }
    toast.success("Growth initiative added");
    return true;
  };

  const handleQuickCreate = async () => {
    const ok = await createInitiative(quickForm);
    if (ok) {
      setQuickForm(EMPTY_FORM);
      setShowQuickAdd(false);
    }
  };

  const handleModalSave = async () => {
    if (editingItem) {
      const trimmedTitle = modalForm.title.trim();
      if (!trimmedTitle) {
        toast.error("Please enter an initiative name.");
        return;
      }
      await updateRowMeta(
        editingItem,
        {
          title: trimmedTitle,
          statusNote: modalForm.statusNote,
          startDate: modalForm.startDate,
          dueDate: modalForm.dueDate,
          stage: modalForm.stage,
          priority: modalForm.priority,
          assigneeIds: modalForm.assigneeIds,
        },
        "Initiative updated",
      );
      setModalOpen(false);
      setEditingItem(null);
      return;
    }

    const ok = await createInitiative(modalForm);
    if (ok) {
      setModalForm(EMPTY_FORM);
      setModalOpen(false);
    }
  };

  const handleDelete = async (item: GrowthInitiative) => {
    if (!window.confirm(`Delete initiative "${item.title}"?`)) return;
    const previous = items;
    setItems((current) => current.filter((row) => row.id !== item.id));
    const { error } = await supabase.from("growth_initiatives").delete().eq("id", item.id);
    if (error) {
      setItems(previous);
      toast.error("Could not delete initiative: " + error.message);
      return;
    }
    toast.success("Initiative deleted");
  };

  const openEditModal = (item: GrowthInitiative, meta: ParsedRowMeta) => {
    setEditingItem(item);
    setModalForm({
      title: item.title,
      startDate: meta.startDate,
      dueDate: meta.dueDate,
      statusNote: meta.statusNote,
      stage: meta.stage,
      assigneeIds: meta.assigneeIds,
      priority: meta.priority,
    });
    setModalOpen(true);
  };

  const openNewModal = () => {
    setEditingItem(null);
    setModalForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const startCellEdit = (item: GrowthInitiative, field: "title" | "description", initialValue: string) => {
    setEditingCell({ id: item.id, field });
    setCellDraft(initialValue);
  };

  const commitCellEdit = async (
    item: GrowthInitiative,
    meta: ParsedRowMeta,
    field: "title" | "description",
    overrideVal?: string,
  ) => {
    if (overrideVal === undefined && (!editingCell || editingCell.id !== item.id || editingCell.field !== field)) {
      return;
    }
    const nextVal = (overrideVal !== undefined ? overrideVal : cellDraft).trim();
    setEditingCell(null);

    if (field === "title") {
      if (!nextVal) {
        toast.error("Initiative name cannot be empty.");
        return;
      }
      if (nextVal !== item.title) {
        await updateRowMeta(item, { title: nextVal });
      }
    } else if (nextVal !== meta.statusNote) {
      await updateRowMeta(item, { statusNote: nextVal });
    }
  };

  return (
    <div className={cn("space-y-4", !compact && "space-y-6")}>
      {!compact && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <SummaryStat label="Total Initiatives" value={counts.total} icon={Rocket} tone="bg-gold/15 text-amber-700" />
          <SummaryStat label="To Do" value={counts.todo} icon={CircleDot} tone="bg-red-50 text-red-700" />
          <SummaryStat label="In Progress" value={counts.inProgress} icon={Clock3} tone="bg-amber-50 text-amber-700" />
          <SummaryStat label="Complete" value={counts.complete} icon={CheckCircle2} tone="bg-emerald-50 text-emerald-700" />
          <SummaryStat label="High Priority" value={counts.highPriority} icon={Flame} tone="bg-rose-50 text-rose-700" />
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search initiatives..."
              className="h-9 pl-8 text-xs"
            />
          </div>

          <Select value={stageFilter} onValueChange={setStageFilter}>
            <SelectTrigger className="h-9 w-[135px] text-xs font-medium">
              <SelectValue placeholder="All Stages" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Stages</SelectItem>
              {STAGE_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={assigneeFilter} onValueChange={setAssigneeFilter}>
            <SelectTrigger className="h-9 w-[160px] text-xs font-medium">
              <SelectValue placeholder="All Assignees" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Assignees</SelectItem>
              <SelectItem value="unassigned">Unassigned</SelectItem>
              {profiles.map((profile) => (
                <SelectItem key={profile.id} value={profile.id}>
                  {profile.full_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={priorityFilter} onValueChange={setPriorityFilter}>
            <SelectTrigger className="h-9 w-[135px] text-xs font-medium">
              <SelectValue placeholder="All Priorities" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Priorities</SelectItem>
              {PRIORITY_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {compact && (
            <div className="mr-2 flex items-center gap-1.5 text-[11px] font-bold">
              <Badge variant="outline" className="border-red-200 bg-red-50 text-red-700">
                {counts.todo} To Do
              </Badge>
              <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-800">
                {counts.inProgress} In Progress
              </Badge>
              <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700">
                {counts.complete} Complete
              </Badge>
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowQuickAdd((prev) => !prev)}
            className="h-9 text-xs font-bold"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            {showQuickAdd ? "Close Quick Row" : "Quick Add Row"}
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={openNewModal}
            className="h-9 bg-gold text-xs font-black text-black hover:bg-gold/90"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            Add Initiative
          </Button>

          {compact && (
            <Button asChild variant="outline" size="sm" className="h-9 text-xs font-bold">
              <Link to="/growth-initiatives">
                Open Full View <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* Table */}
      <Card className="overflow-hidden border shadow-sm">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="min-w-[220px] text-[10px] font-black uppercase tracking-widest">
                  Initiative
                </TableHead>
                <TableHead className="w-[145px] text-[10px] font-black uppercase tracking-widest">
                  Start Date
                </TableHead>
                <TableHead className="w-[145px] text-[10px] font-black uppercase tracking-widest">
                  Due Date
                </TableHead>
                <TableHead className="min-w-[175px] text-[10px] font-black uppercase tracking-widest">
                  Status
                </TableHead>
                <TableHead className="w-[145px] text-[10px] font-black uppercase tracking-widest">
                  Stage
                </TableHead>
                <TableHead className="min-w-[210px] text-[10px] font-black uppercase tracking-widest">
                  Assignee
                </TableHead>
                <TableHead className="w-[120px] text-[10px] font-black uppercase tracking-widest">
                  Priority
                </TableHead>
                <TableHead className="w-[90px] text-right text-[10px] font-black uppercase tracking-widest">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {showQuickAdd && (
                <TableRow className="bg-gold/5 hover:bg-gold/10">
                  <TableCell>
                    <Input
                      value={quickForm.title}
                      onChange={(e) => setQuickForm((f) => ({ ...f, title: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleQuickCreate();
                      }}
                      placeholder="New initiative..."
                      className="h-8 bg-background text-xs font-semibold"
                    />
                  </TableCell>
                  <TableCell>
                    <DatePickerCell
                      value={quickForm.startDate}
                      onChange={(startDate) => setQuickForm((f) => ({ ...f, startDate }))}
                      placeholder="Start date"
                    />
                  </TableCell>
                  <TableCell>
                    <DatePickerCell
                      value={quickForm.dueDate}
                      onChange={(dueDate) => setQuickForm((f) => ({ ...f, dueDate }))}
                      placeholder="Due date"
                    />
                  </TableCell>
                  <TableCell>
                    <StatusCalendarInput
                      value={quickForm.statusNote}
                      onChange={(statusNote) => setQuickForm((f) => ({ ...f, statusNote }))}
                      onCommit={(override) => {
                        if (override !== undefined) {
                          setQuickForm((f) => ({ ...f, statusNote: override }));
                        }
                      }}
                      placeholder="Status or date..."
                    />
                  </TableCell>
                  <TableCell>
                    <Select
                      value={quickForm.stage}
                      onValueChange={(value) => setQuickForm((f) => ({ ...f, stage: value as InitiativeStage }))}
                    >
                      <SelectTrigger
                        className={cn(
                          "h-8 w-[135px] rounded-full text-xs font-bold",
                          getStageMeta(quickForm.stage).pillClass,
                        )}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {STAGE_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    <MultiAssigneePicker
                      selectedIds={quickForm.assigneeIds}
                      profiles={profiles}
                      profileNameMap={profileNameMap}
                      onChange={(assigneeIds) => setQuickForm((f) => ({ ...f, assigneeIds }))}
                    />
                  </TableCell>
                  <TableCell>
                    <Select
                      value={quickForm.priority}
                      onValueChange={(value) => setQuickForm((f) => ({ ...f, priority: value as InitiativePriority }))}
                    >
                      <SelectTrigger
                        className={cn(
                          "h-8 w-[110px] rounded-full text-xs font-bold",
                          getPriorityMeta(quickForm.priority).pillClass,
                        )}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PRIORITY_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      type="button"
                      size="sm"
                      disabled={creating}
                      onClick={handleQuickCreate}
                      className="h-8 bg-gold px-3 text-xs font-black text-black hover:bg-gold/90"
                    >
                      {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Save"}
                    </Button>
                  </TableCell>
                </TableRow>
              )}

              {loading ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-gold" />
                    Loading growth initiatives...
                  </TableCell>
                </TableRow>
              ) : filteredItems.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-12 text-center">
                    <Rocket className="mx-auto mb-2 h-8 w-8 text-muted-foreground/30" />
                    <p className="text-sm font-bold text-muted-foreground">
                      {items.length === 0
                        ? "No growth initiatives added yet."
                        : "No initiatives match the selected filters."}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Click <span className="font-semibold text-foreground">Quick Add Row</span> or{" "}
                      <span className="font-semibold text-foreground">Add Initiative</span> to add one.
                    </p>
                  </TableCell>
                </TableRow>
              ) : (
                filteredItems.map(({ item, meta }) => {
                  const stageMeta = getStageMeta(meta.stage);
                  const priorityMeta = getPriorityMeta(meta.priority);
                  const isOverdue = Boolean(
                    meta.dueDate && meta.stage !== "complete" && meta.dueDate < todayIST,
                  );
                  const isSaving = savingIds.has(item.id);
                  const isEditingTitle = editingCell?.id === item.id && editingCell.field === "title";
                  const isEditingDesc = editingCell?.id === item.id && editingCell.field === "description";

                  return (
                    <TableRow key={item.id} className="group hover:bg-muted/20">
                      {/* Initiative */}
                      <TableCell className="align-middle font-bold">
                        {isEditingTitle ? (
                          <Input
                            autoFocus
                            value={cellDraft}
                            onChange={(e) => setCellDraft(e.target.value)}
                            onBlur={() => commitCellEdit(item, meta, "title")}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") commitCellEdit(item, meta, "title");
                              if (e.key === "Escape") setEditingCell(null);
                            }}
                            className="h-8 text-xs font-bold"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => startCellEdit(item, "title", item.title)}
                            title="Click to edit initiative"
                            className="w-full rounded px-1.5 py-1 text-left text-sm font-bold leading-snug text-foreground transition-colors hover:bg-muted/60"
                          >
                            {item.title}
                          </button>
                        )}
                      </TableCell>

                      {/* Start Date */}
                      <TableCell className="align-middle">
                        <DatePickerCell
                          value={meta.startDate}
                          placeholder="Start date"
                          onChange={(startDate) => updateRowMeta(item, { startDate })}
                        />
                      </TableCell>

                      {/* Due Date */}
                      <TableCell className="align-middle">
                        <DatePickerCell
                          value={meta.dueDate}
                          placeholder="Due date"
                          overdue={isOverdue}
                          onChange={(dueDate) => updateRowMeta(item, { dueDate })}
                        />
                      </TableCell>

                      {/* Status (text or calendar date) */}
                      <TableCell className="align-middle">
                        {isEditingDesc ? (
                          <StatusCalendarInput
                            autoFocus
                            value={cellDraft}
                            onChange={setCellDraft}
                            onCommit={(override) => commitCellEdit(item, meta, "description", override)}
                            onCancel={() => setEditingCell(null)}
                          />
                        ) : (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startCellEdit(item, "description", meta.statusNote)}
                              title="Click to edit status"
                              className={cn(
                                "min-w-0 flex-1 rounded px-1.5 py-1 text-left text-xs transition-colors hover:bg-muted/60",
                                meta.statusNote ? "font-medium text-foreground" : "italic text-muted-foreground/70",
                              )}
                            >
                              {meta.statusNote || "Add status..."}
                            </button>
                            <Popover>
                              <PopoverTrigger asChild>
                                <button
                                  type="button"
                                  title="Pick status date from calendar"
                                  aria-label={`Pick status date for ${item.title}`}
                                  className="shrink-0 rounded p-1 text-muted-foreground/70 hover:bg-muted hover:text-foreground"
                                >
                                  <CalendarIcon className="h-3.5 w-3.5" />
                                </button>
                              </PopoverTrigger>
                              <PopoverContent className="w-auto p-0" align="start">
                                <Calendar
                                  mode="single"
                                  onSelect={(date) => {
                                    if (!date) return;
                                    updateRowMeta(item, { statusNote: formatDateLabel(toDateKey(date)) });
                                  }}
                                  initialFocus
                                />
                              </PopoverContent>
                            </Popover>
                          </div>
                        )}
                      </TableCell>

                      {/* Stage dropdown (To Do / In Progress / Complete) */}
                      <TableCell className="align-middle">
                        <Select
                          value={stageMeta.value}
                          onValueChange={(value) => updateRowMeta(item, { stage: value as InitiativeStage })}
                        >
                          <SelectTrigger
                            className={cn(
                              "h-8 w-[135px] rounded-full border text-xs font-bold shadow-none",
                              stageMeta.pillClass,
                            )}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {STAGE_OPTIONS.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>

                      {/* Multi-Assignee dropdown */}
                      <TableCell className="align-middle">
                        <MultiAssigneePicker
                          selectedIds={meta.assigneeIds}
                          profiles={profiles}
                          profileNameMap={profileNameMap}
                          onChange={(assigneeIds) => updateRowMeta(item, { assigneeIds })}
                        />
                      </TableCell>

                      {/* Priority dropdown */}
                      <TableCell className="align-middle">
                        <Select
                          value={priorityMeta.value}
                          onValueChange={(value) => updateRowMeta(item, { priority: value as InitiativePriority })}
                        >
                          <SelectTrigger
                            className={cn(
                              "h-8 w-[110px] rounded-full border text-xs font-bold shadow-none",
                              priorityMeta.pillClass,
                            )}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {PRIORITY_OPTIONS.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>

                      {/* Actions */}
                      <TableCell className="text-right align-middle">
                        <div className="flex items-center justify-end gap-1">
                          {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => openEditModal(item, meta)}
                            aria-label={`Edit ${item.title}`}
                            className="h-7 w-7 text-muted-foreground hover:text-foreground"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDelete(item)}
                            aria-label={`Delete ${item.title}`}
                            className="h-7 w-7 text-red-500 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* Add / Edit Initiative Modal */}
      <Dialog
        open={modalOpen}
        onOpenChange={(open) => {
          setModalOpen(open);
          if (!open) setEditingItem(null);
        }}
      >
        <DialogContent className="sm:max-w-[540px]">
          <DialogHeader>
            <DialogTitle className="font-black">
              {editingItem ? "Edit Growth Initiative" : "Add Growth Initiative"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="gi-title">Initiative</Label>
              <Input
                id="gi-title"
                value={modalForm.title}
                onChange={(e) => setModalForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="e.g. Try Clay, Video Editor, Notion landing page"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Start Date</Label>
                <DatePickerCell
                  value={modalForm.startDate}
                  onChange={(startDate) => setModalForm((f) => ({ ...f, startDate }))}
                  placeholder="Pick start date"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Due Date</Label>
                <DatePickerCell
                  value={modalForm.dueDate}
                  onChange={(dueDate) => setModalForm((f) => ({ ...f, dueDate }))}
                  placeholder="Pick due date"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Status (type or pick date from calendar)</Label>
              <StatusCalendarInput
                value={modalForm.statusNote}
                onChange={(statusNote) => setModalForm((f) => ({ ...f, statusNote }))}
                onCommit={(override) => {
                  if (override !== undefined) {
                    setModalForm((f) => ({ ...f, statusNote: override }));
                  }
                }}
                placeholder="e.g. 22 Dec 2026 or Waiting on vendor..."
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Stage</Label>
                <Select
                  value={modalForm.stage}
                  onValueChange={(value) => setModalForm((f) => ({ ...f, stage: value as InitiativeStage }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STAGE_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Priority</Label>
                <Select
                  value={modalForm.priority}
                  onValueChange={(value) => setModalForm((f) => ({ ...f, priority: value as InitiativePriority }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PRIORITY_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Assignees (select one or more)</Label>
              <MultiAssigneePicker
                fullWidth
                selectedIds={modalForm.assigneeIds}
                profiles={profiles}
                profileNameMap={profileNameMap}
                onChange={(assigneeIds) => setModalForm((f) => ({ ...f, assigneeIds }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={creating}
              onClick={handleModalSave}
              className="bg-gold font-black text-black hover:bg-gold/90"
            >
              {creating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {editingItem ? "Save Changes" : "Add Initiative"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
