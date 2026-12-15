import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  CheckCircle2,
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
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { sortAlphabetically } from "@/utils/sort";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import type { GrowthInitiative, Profile } from "@/types";

export type InitiativeStage = "todo" | "in_progress" | "complete";
export type InitiativePriority = "high" | "medium" | "low";
export type TeamProfileOption = Pick<Profile, "id" | "full_name">;

type FormState = {
  title: string;
  statusNote: string;
  stage: InitiativeStage;
  ownerId: string;
  priority: InitiativePriority;
};

const EMPTY_FORM: FormState = {
  title: "",
  statusNote: "",
  stage: "todo",
  ownerId: "unassigned",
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

function getStageMeta(value: string | null | undefined) {
  const stage = normalizeStage(value);
  return STAGE_OPTIONS.find((item) => item.value === stage) || STAGE_OPTIONS[0];
}

function getPriorityMeta(value: string | null | undefined) {
  const priority = normalizePriority(value);
  return PRIORITY_OPTIONS.find((item) => item.value === priority) || PRIORITY_OPTIONS[1];
}

function getAssigneeBadgeClass(name: string | null | undefined) {
  if (!name) return "border-border bg-muted/40 text-muted-foreground";
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return ASSIGNEE_PALETTES[hash % ASSIGNEE_PALETTES.length];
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

  const counts = useMemo(() => {
    let todo = 0;
    let inProgress = 0;
    let complete = 0;
    let highPriority = 0;
    for (const item of items) {
      const stage = normalizeStage(item.status);
      if (stage === "todo") todo += 1;
      else if (stage === "in_progress") inProgress += 1;
      else complete += 1;
      if (stage !== "complete" && normalizePriority(item.estimated_impact) === "high") {
        highPriority += 1;
      }
    }
    return { total: items.length, todo, inProgress, complete, highPriority };
  }, [items]);

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return items
      .filter((item) => {
        const stage = normalizeStage(item.status);
        const priority = normalizePriority(item.estimated_impact);
        const ownerName = item.owner_id ? profileNameMap.get(item.owner_id) || "" : "";

        if (stageFilter !== "all" && stage !== stageFilter) return false;
        if (priorityFilter !== "all" && priority !== priorityFilter) return false;
        if (assigneeFilter === "unassigned" && item.owner_id) return false;
        if (assigneeFilter !== "all" && assigneeFilter !== "unassigned" && item.owner_id !== assigneeFilter) {
          return false;
        }
        if (
          query &&
          !`${item.title} ${item.description || ""} ${ownerName}`.toLowerCase().includes(query)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const stageOrderDiff = getStageMeta(a.status).order - getStageMeta(b.status).order;
        if (stageOrderDiff !== 0) return stageOrderDiff;
        const priorityOrderDiff =
          getPriorityMeta(a.estimated_impact).order - getPriorityMeta(b.estimated_impact).order;
        if (priorityOrderDiff !== 0) return priorityOrderDiff;
        return (b.created_at || "").localeCompare(a.created_at || "");
      });
  }, [assigneeFilter, items, priorityFilter, profileNameMap, search, stageFilter]);

  const updateRowFields = async (
    id: string,
    patch: Partial<Pick<GrowthInitiative, "title" | "description" | "status" | "owner_id" | "estimated_impact">>,
    successMessage?: string,
  ) => {
    const previous = items.find((item) => item.id === id);
    if (!previous) return;

    const timestamp = new Date().toISOString();
    setSavingIds((current) => new Set(current).add(id));
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, ...patch, updated_at: timestamp } : item)),
    );

    const { error } = await supabase
      .from("growth_initiatives")
      .update({ ...patch, updated_at: timestamp })
      .eq("id", id);

    setSavingIds((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });

    if (error) {
      setItems((current) => current.map((item) => (item.id === id ? previous : item)));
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

    setCreating(true);
    const { data, error } = await supabase
      .from("growth_initiatives")
      .insert({
        title: trimmedTitle,
        description: form.statusNote.trim() || null,
        status: form.stage,
        owner_id: form.ownerId === "unassigned" ? null : form.ownerId,
        estimated_impact: form.priority,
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
      await updateRowFields(
        editingItem.id,
        {
          title: trimmedTitle,
          description: modalForm.statusNote.trim() || null,
          status: modalForm.stage,
          owner_id: modalForm.ownerId === "unassigned" ? null : modalForm.ownerId,
          estimated_impact: modalForm.priority,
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

  const openEditModal = (item: GrowthInitiative) => {
    setEditingItem(item);
    setModalForm({
      title: item.title,
      statusNote: item.description || "",
      stage: normalizeStage(item.status),
      ownerId: item.owner_id || "unassigned",
      priority: normalizePriority(item.estimated_impact),
    });
    setModalOpen(true);
  };

  const openNewModal = () => {
    setEditingItem(null);
    setModalForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const startCellEdit = (item: GrowthInitiative, field: "title" | "description") => {
    setEditingCell({ id: item.id, field });
    setCellDraft(field === "title" ? item.title : item.description || "");
  };

  const commitCellEdit = async (item: GrowthInitiative, field: "title" | "description") => {
    if (!editingCell || editingCell.id !== item.id || editingCell.field !== field) return;
    const nextVal = cellDraft.trim();
    setEditingCell(null);

    if (field === "title") {
      if (!nextVal) {
        toast.error("Initiative name cannot be empty.");
        return;
      }
      if (nextVal !== item.title) {
        await updateRowFields(item.id, { title: nextVal });
      }
    } else {
      const currentDesc = item.description || "";
      if (nextVal !== currentDesc) {
        await updateRowFields(item.id, { description: nextVal || null });
      }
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
                <TableHead className="min-w-[240px] text-[10px] font-black uppercase tracking-widest">
                  Initiative
                </TableHead>
                <TableHead className="min-w-[160px] text-[10px] font-black uppercase tracking-widest">
                  Status
                </TableHead>
                <TableHead className="w-[160px] text-[10px] font-black uppercase tracking-widest">
                  Stage
                </TableHead>
                <TableHead className="w-[190px] text-[10px] font-black uppercase tracking-widest">
                  Assignee
                </TableHead>
                <TableHead className="w-[130px] text-[10px] font-black uppercase tracking-widest">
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
                      placeholder="New initiative (e.g. Video Editor)..."
                      className="h-8 bg-background text-xs font-semibold"
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      value={quickForm.statusNote}
                      onChange={(e) => setQuickForm((f) => ({ ...f, statusNote: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleQuickCreate();
                      }}
                      placeholder="e.g. 15th May / Waiting on brief"
                      className="h-8 bg-background text-xs"
                    />
                  </TableCell>
                  <TableCell>
                    <Select
                      value={quickForm.stage}
                      onValueChange={(value) => setQuickForm((f) => ({ ...f, stage: value as InitiativeStage }))}
                    >
                      <SelectTrigger
                        className={cn(
                          "h-8 w-[140px] rounded-full text-xs font-bold",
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
                    <Select
                      value={quickForm.ownerId}
                      onValueChange={(value) => setQuickForm((f) => ({ ...f, ownerId: value }))}
                    >
                      <SelectTrigger className="h-8 w-[170px] rounded-full bg-background text-xs font-semibold">
                        <SelectValue placeholder="Assignee" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="unassigned">Unassigned</SelectItem>
                        {profiles.map((profile) => (
                          <SelectItem key={profile.id} value={profile.id}>
                            {profile.full_name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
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
                  <TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-gold" />
                    Loading growth initiatives...
                  </TableCell>
                </TableRow>
              ) : filteredItems.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-12 text-center">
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
                filteredItems.map((item) => {
                  const stageMeta = getStageMeta(item.status);
                  const priorityMeta = getPriorityMeta(item.estimated_impact);
                  const assigneeName = item.owner_id ? profileNameMap.get(item.owner_id) || "Unknown" : null;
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
                            onBlur={() => commitCellEdit(item, "title")}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") commitCellEdit(item, "title");
                              if (e.key === "Escape") setEditingCell(null);
                            }}
                            className="h-8 text-xs font-bold"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => startCellEdit(item, "title")}
                            title="Click to edit initiative"
                            className="w-full rounded px-1.5 py-1 text-left text-sm font-bold leading-snug text-foreground transition-colors hover:bg-muted/60"
                          >
                            {item.title}
                          </button>
                        )}
                      </TableCell>

                      {/* Status (text / date / notes) */}
                      <TableCell className="align-middle">
                        {isEditingDesc ? (
                          <Input
                            autoFocus
                            value={cellDraft}
                            onChange={(e) => setCellDraft(e.target.value)}
                            onBlur={() => commitCellEdit(item, "description")}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") commitCellEdit(item, "description");
                              if (e.key === "Escape") setEditingCell(null);
                            }}
                            placeholder="e.g. 3rd May / update"
                            className="h-8 text-xs"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => startCellEdit(item, "description")}
                            title="Click to edit status"
                            className={cn(
                              "w-full rounded px-1.5 py-1 text-left text-xs transition-colors hover:bg-muted/60",
                              item.description ? "font-medium text-foreground" : "italic text-muted-foreground/70",
                            )}
                          >
                            {item.description || "Click to add status..."}
                          </button>
                        )}
                      </TableCell>

                      {/* Stage dropdown (To Do / In Progress / Complete) */}
                      <TableCell className="align-middle">
                        <Select
                          value={stageMeta.value}
                          onValueChange={(value) => updateRowFields(item.id, { status: value })}
                        >
                          <SelectTrigger
                            className={cn(
                              "h-8 w-[140px] rounded-full border text-xs font-bold shadow-none",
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

                      {/* Assignee dropdown */}
                      <TableCell className="align-middle">
                        <Select
                          value={item.owner_id || "unassigned"}
                          onValueChange={(value) =>
                            updateRowFields(item.id, { owner_id: value === "unassigned" ? null : value })
                          }
                        >
                          <SelectTrigger
                            className={cn(
                              "h-8 w-[170px] rounded-full border text-xs font-semibold shadow-none",
                              getAssigneeBadgeClass(assigneeName),
                            )}
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <UserRound className="h-3 w-3 shrink-0 opacity-70" />
                              <SelectValue placeholder="Unassigned" />
                            </span>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="unassigned">Unassigned</SelectItem>
                            {profiles.map((profile) => (
                              <SelectItem key={profile.id} value={profile.id}>
                                {profile.full_name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>

                      {/* Priority dropdown */}
                      <TableCell className="align-middle">
                        <Select
                          value={priorityMeta.value}
                          onValueChange={(value) => updateRowFields(item.id, { estimated_impact: value })}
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
                            onClick={() => openEditModal(item)}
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
        <DialogContent className="sm:max-w-[500px]">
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
                placeholder="e.g. Video Editor, Figure Proxy, Notion landing page"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="gi-status-note">Status / Target Date</Label>
              <Textarea
                id="gi-status-note"
                rows={2}
                value={modalForm.statusNote}
                onChange={(e) => setModalForm((f) => ({ ...f, statusNote: e.target.value }))}
                placeholder="e.g. 15th May, Waiting on vendor approval..."
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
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
                <Label>Assignee</Label>
                <Select
                  value={modalForm.ownerId}
                  onValueChange={(value) => setModalForm((f) => ({ ...f, ownerId: value }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Unassigned" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="unassigned">Unassigned</SelectItem>
                    {profiles.map((profile) => (
                      <SelectItem key={profile.id} value={profile.id}>
                        {profile.full_name}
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
