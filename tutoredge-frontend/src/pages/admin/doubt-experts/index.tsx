import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AdminDashboardLayout from "@/components/admin-dashboard/AdminDashboardLayout";
import leadService, { StudentLead } from "@/services/leadService";
import toast from "react-hot-toast";
import {
  Globe,
  Users,
  CheckCircle,
  XCircle,
  Clock,
  Award,
  Search,
  Plus,
  Eye,
  Edit,
  Phone,
  Mail,
  MapPin,
  BookOpen,
  Loader,
  Sparkles,
  UserCheck,
  ShieldCheck,
} from "lucide-react";

type DoubtExpertTutor = {
  _id: string;
  fullName: string;
  email: string;
  phone?: string;
  subjects?: string[];
  classesTaught?: string[];
  qualification?: string;
  yearsOfExperience?: number;
  status?: string;
  isProfileComplete?: boolean;
  isDoubtExpert?: boolean;
  doubtExpertApprovedAt?: string;
  location?: {
    city?: string;
    state?: string;
    country?: string;
  };
};

type AdminInterestItem = {
  _id: string;
  status: "pending" | "shortlisted" | "approved" | "rejected";
  message?: string;
  availability?: string;
  adminNote?: string;
  createdAt: string;
  reviewedAt?: string;
  tutorId?: DoubtExpertTutor;
  leadId?: StudentLead;
};

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: "$",
  GBP: "£",
  CAD: "CA$",
  AED: "AED ",
  SGD: "S$",
  AUD: "A$",
  EUR: "€",
  INR: "₹",
};

function getCurrencySymbol(currency?: string) {
  if (!currency) return "$";
  return CURRENCY_SYMBOLS[currency.toUpperCase()] || `${currency} `;
}

export default function AdminDoubtExpertsPage() {
  const [activeTab, setActiveTab] = useState<"interests" | "tutors" | "leads">("interests");
  const [interests, setInterests] = useState<AdminInterestItem[]>([]);
  const [tutors, setTutors] = useState<DoubtExpertTutor[]>([]);
  const [intlLeads, setIntlLeads] = useState<StudentLead[]>([]);
  const [loading, setLoading] = useState(true);

  const [interestStatusFilter, setInterestStatusFilter] = useState("all");
  const [interestSearch, setInterestSearch] = useState("");
  const [tutorSearch, setTutorSearch] = useState("");
  const [tutorRoleFilter, setTutorRoleFilter] = useState<"all" | "doubt_expert" | "home_only">("all");

  const [processingId, setProcessingId] = useState<string | null>(null);
  const [noteInputs, setNoteInputs] = useState<Record<string, string>>({});

  const fetchAll = async () => {
    try {
      setLoading(true);
      const [interestsRes, tutorsRes, leadsRes] = await Promise.all([
        leadService.adminGetDoubtExpertInterests(),
        leadService.adminGetDoubtExpertTutors(),
        leadService.adminGetAllLeads(),
      ]);

      const interestsList: AdminInterestItem[] = interestsRes?.data || [];
      setInterests(interestsList);
      const initialNotes: Record<string, string> = {};
      interestsList.forEach((i) => {
        initialNotes[i._id] = i.adminNote || "";
      });
      setNoteInputs(initialNotes);

      setTutors(tutorsRes?.data || []);

      const allLeads: StudentLead[] = Array.isArray(leadsRes?.data) ? leadsRes.data : [];
      const international = allLeads.filter(
        (l) =>
          l.leadRoleType === "doubt_expert" ||
          (l.location?.country &&
            l.location.country.trim() !== "" &&
            l.location.country.trim().toLowerCase() !== "india")
      );
      setIntlLeads(international);
    } catch (err: any) {
      console.error("Failed to fetch doubt expert admin data:", err);
      toast.error(err.response?.data?.message || "Failed to load Doubt Expert data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const handleToggleTutorRole = async (tutor: DoubtExpertTutor) => {
    const nextValue = !tutor.isDoubtExpert;
    try {
      setProcessingId(tutor._id);
      const res = await leadService.adminToggleTutorDoubtExpert(tutor._id, nextValue);
      toast.success(
        res?.message ||
          (nextValue ? "Tutor added to Doubt Expert role" : "Tutor removed from Doubt Expert role")
      );
      setTutors((prev) =>
        prev.map((t) => (t._id === tutor._id ? { ...t, isDoubtExpert: nextValue } : t))
      );
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to update role");
    } finally {
      setProcessingId(null);
    }
  };

  const handleUpdateInterest = async (
    interestId: string,
    status: "shortlisted" | "approved" | "rejected" | "pending"
  ) => {
    try {
      setProcessingId(interestId);
      const res = await leadService.adminUpdateDoubtExpertInterest(interestId, {
        status,
        adminNote: noteInputs[interestId] || "",
      });
      toast.success(res?.message || `Interest marked as ${status}`);
      await fetchAll();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to update interest");
    } finally {
      setProcessingId(null);
    }
  };

  const filteredInterests = useMemo(() => {
    const q = interestSearch.toLowerCase().trim();
    return interests.filter((item) => {
      const matchesStatus =
        interestStatusFilter === "all" || item.status === interestStatusFilter;
      const matchesQuery =
        !q ||
        (item.tutorId?.fullName || "").toLowerCase().includes(q) ||
        (item.tutorId?.email || "").toLowerCase().includes(q) ||
        (item.leadId?.subject || "").toLowerCase().includes(q) ||
        (item.leadId?.location?.country || "").toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [interests, interestStatusFilter, interestSearch]);

  const filteredTutors = useMemo(() => {
    const q = tutorSearch.toLowerCase().trim();
    return tutors.filter((t) => {
      if (tutorRoleFilter === "doubt_expert" && !t.isDoubtExpert) return false;
      if (tutorRoleFilter === "home_only" && t.isDoubtExpert) return false;

      if (!q) return true;
      const subjectsStr = (t.subjects || []).join(" ").toLowerCase();
      return (
        (t.fullName || "").toLowerCase().includes(q) ||
        (t.email || "").toLowerCase().includes(q) ||
        (t.phone || "").toLowerCase().includes(q) ||
        (t.location?.city || "").toLowerCase().includes(q) ||
        subjectsStr.includes(q)
      );
    });
  }, [tutors, tutorSearch, tutorRoleFilter]);

  const stats = {
    doubtExpertsCount: tutors.filter((t) => t.isDoubtExpert).length,
    pendingInterests: interests.filter((i) => i.status === "pending").length,
    approvedInterests: interests.filter((i) => i.status === "approved").length,
    intlLeadsCount: intlLeads.length,
  };

  return (
    <AdminDashboardLayout>
      <div className="p-6 space-y-6 bg-slate-50 min-h-screen">
        {/* HEADER */}
        <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-cyan-900 p-6 sm:p-8 text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-cyan-400/20 border border-cyan-300/30 px-3 py-1 text-xs font-bold text-cyan-200 mb-2">
              <Sparkles className="h-3.5 w-3.5" />
              Admin Control Center
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold flex items-center gap-2.5">
              <Globe className="h-7 w-7 text-cyan-300" />
              Doubt Expert Role & Global Leads
            </h1>
            <p className="text-sm text-indigo-100 mt-1">
              Assign tutors to the Doubt Expert role, manage other-country leads, and review tutor interests.
            </p>
          </div>
          <Link href="/admin/create-lead?type=doubt_expert">
            <button className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 px-5 py-3 text-sm font-bold text-white shadow-lg hover:shadow-xl transition-all">
              <Plus className="h-4 w-4" />
              Create Other-Country Lead
            </button>
          </Link>
        </div>

        {/* STATS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-slate-500">Pending Interests</span>
              <Clock className="h-5 w-5 text-amber-500" />
            </div>
            <p className="text-3xl font-black text-slate-900 mt-2">{stats.pendingInterests}</p>
            <p className="text-xs text-slate-500 mt-1">Awaiting admin review</p>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-slate-500">Approved Doubt Experts</span>
              <ShieldCheck className="h-5 w-5 text-cyan-600" />
            </div>
            <p className="text-3xl font-black text-cyan-700 mt-2">{stats.doubtExpertsCount}</p>
            <p className="text-xs text-slate-500 mt-1">Tutors with dashboard access</p>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-slate-500">Other-Country Leads</span>
              <Globe className="h-5 w-5 text-indigo-600" />
            </div>
            <p className="text-3xl font-black text-indigo-700 mt-2">{stats.intlLeadsCount}</p>
            <p className="text-xs text-slate-500 mt-1">USA, UK, Canada, UAE, etc.</p>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-slate-500">Approved Interests</span>
              <CheckCircle className="h-5 w-5 text-emerald-600" />
            </div>
            <p className="text-3xl font-black text-emerald-700 mt-2">{stats.approvedInterests}</p>
            <p className="text-xs text-slate-500 mt-1">Matched with international leads</p>
          </div>
        </div>

        {/* TABS */}
        <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-sm w-fit">
          <button
            onClick={() => setActiveTab("interests")}
            className={`px-4 py-2.5 rounded-xl text-sm font-bold transition-all ${
              activeTab === "interests"
                ? "bg-gradient-to-r from-indigo-600 to-cyan-600 text-white shadow-md"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Tutor Interests ({interests.length})
          </button>
          <button
            onClick={() => setActiveTab("tutors")}
            className={`px-4 py-2.5 rounded-xl text-sm font-bold transition-all ${
              activeTab === "tutors"
                ? "bg-gradient-to-r from-indigo-600 to-cyan-600 text-white shadow-md"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Assign Doubt Expert Tutors ({stats.doubtExpertsCount}/{tutors.length})
          </button>
          <button
            onClick={() => setActiveTab("leads")}
            className={`px-4 py-2.5 rounded-xl text-sm font-bold transition-all ${
              activeTab === "leads"
                ? "bg-gradient-to-r from-indigo-600 to-cyan-600 text-white shadow-md"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Other-Country Leads ({intlLeads.length})
          </button>
        </div>

        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 py-16 flex flex-col items-center justify-center">
            <Loader className="h-10 w-10 animate-spin text-indigo-600 mb-3" />
            <p className="text-sm text-slate-500 font-medium">Loading Doubt Expert management...</p>
          </div>
        ) : activeTab === "interests" ? (
          /* TAB 1: INTERESTS FROM DOUBT EXPERTS */
          <div className="space-y-4">
            <div className="bg-white rounded-2xl p-4 border border-slate-200 flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={interestSearch}
                  onChange={(e) => setInterestSearch(e.target.value)}
                  placeholder="Search by tutor name, email, subject, or country..."
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
              <select
                value={interestStatusFilter}
                onChange={(e) => setInterestStatusFilter(e.target.value)}
                className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold bg-white"
              >
                <option value="all">All Statuses</option>
                <option value="pending">Pending</option>
                <option value="shortlisted">Shortlisted</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>

            {filteredInterests.length === 0 ? (
              <div className="bg-white rounded-2xl border-2 border-dashed border-slate-300 p-12 text-center">
                <Users className="h-12 w-12 text-slate-300 mx-auto mb-3" />
                <h3 className="text-lg font-bold text-slate-800">No Doubt Expert Interests Found</h3>
                <p className="text-sm text-slate-500 mt-1">
                  When Doubt Expert tutors express interest in other-country leads, they will appear here.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {filteredInterests.map((item) => {
                  const tutor = item.tutorId;
                  const lead = item.leadId;
                  const isBusy = processingId === item._id;

                  return (
                    <div
                      key={item._id}
                      className="bg-white rounded-2xl border-2 border-slate-200 p-6 shadow-sm space-y-4"
                    >
                      {/* Lead + Status */}
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <span className="inline-flex items-center gap-1 rounded-full bg-cyan-50 border border-cyan-200 px-3 py-0.5 text-xs font-bold text-cyan-900">
                            <Globe className="h-3.5 w-3.5" />
                            {lead?.location?.country || "International"}
                            {lead?.location?.city ? ` • ${lead.location.city}` : ""}
                          </span>
                          <h3 className="text-lg font-extrabold text-slate-900 mt-2">
                            {lead?.subject || "Subject"} — {lead?.studentClass || "Class"}
                          </h3>
                          {lead && (
                            <p className="text-xs text-slate-500 mt-0.5">
                              Budget: {getCurrencySymbol(lead.currency)}
                              {lead.budget?.toLocaleString()}/
                              {lead.budgetType === "per_hour" ? "hr" : "mo"} •{" "}
                              <span className="capitalize">{lead.teachingMode}</span>
                            </p>
                          )}
                        </div>

                        <span
                          className={`px-3 py-1 rounded-full text-xs font-bold capitalize border ${
                            item.status === "approved"
                              ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                              : item.status === "shortlisted"
                              ? "bg-indigo-100 text-indigo-800 border-indigo-200"
                              : item.status === "rejected"
                              ? "bg-rose-100 text-rose-800 border-rose-200"
                              : "bg-amber-100 text-amber-800 border-amber-200"
                          }`}
                        >
                          {item.status}
                        </span>
                      </div>

                      {/* Tutor Info */}
                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-indigo-700 uppercase">
                            Interested Doubt Expert
                          </span>
                          {tutor?._id && (
                            <Link
                              href={`/admin/users/tutors/${tutor._id}`}
                              className="text-indigo-600 font-bold hover:underline inline-flex items-center gap-1"
                            >
                              <Eye className="h-3.5 w-3.5" /> Profile
                            </Link>
                          )}
                        </div>
                        <p className="text-sm font-bold text-slate-900">
                          {tutor?.fullName || "Unknown Tutor"}
                        </p>
                        <div className="flex flex-wrap gap-3 text-slate-600">
                          {tutor?.phone && (
                            <span className="inline-flex items-center gap-1">
                              <Phone className="h-3.5 w-3.5" /> {tutor.phone}
                            </span>
                          )}
                          {tutor?.email && (
                            <span className="inline-flex items-center gap-1">
                              <Mail className="h-3.5 w-3.5" /> {tutor.email}
                            </span>
                          )}
                        </div>
                        {tutor?.subjects && tutor.subjects.length > 0 && (
                          <p className="text-slate-600">
                            <span className="font-semibold">Subjects:</span>{" "}
                            {tutor.subjects.join(", ")}
                          </p>
                        )}
                      </div>

                      {/* Tutor Pitch */}
                      {(item.message || item.availability) && (
                        <div className="rounded-xl bg-indigo-50/60 border border-indigo-100 p-3.5 text-xs space-y-1">
                          {item.message && (
                            <p className="text-slate-800">
                              <span className="font-bold">Tutor Message: </span>
                              {item.message}
                            </p>
                          )}
                          {item.availability && (
                            <p className="text-slate-600">
                              <span className="font-bold">Availability: </span>
                              {item.availability}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Lead Parent Contact for Admin */}
                      {(lead?.parentName || lead?.parentPhone || lead?.parentEmail) && (
                        <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3 text-xs">
                          <p className="font-bold text-amber-900 mb-1">Lead Contact (Admin Only)</p>
                          <p className="text-slate-700">
                            {lead.parentName || "Parent"} • {lead.parentPhone || "N/A"}{" "}
                            {lead.parentEmail ? `• ${lead.parentEmail}` : ""}
                          </p>
                        </div>
                      )}

                      {/* Admin Note + Actions */}
                      <div className="space-y-3 pt-2 border-t border-slate-100">
                        <input
                          type="text"
                          value={noteInputs[item._id] ?? ""}
                          onChange={(e) =>
                            setNoteInputs((prev) => ({ ...prev, [item._id]: e.target.value }))
                          }
                          placeholder="Add admin note for tutor / internal tracking..."
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:ring-2 focus:ring-indigo-500 outline-none"
                        />

                        <div className="flex flex-wrap gap-2">
                          <button
                            disabled={isBusy}
                            onClick={() => handleUpdateInterest(item._id, "shortlisted")}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 text-xs font-bold disabled:opacity-50"
                          >
                            <Award className="h-3.5 w-3.5" /> Shortlist
                          </button>
                          <button
                            disabled={isBusy}
                            onClick={() => handleUpdateInterest(item._id, "approved")}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 text-xs font-bold disabled:opacity-50"
                          >
                            <CheckCircle className="h-3.5 w-3.5" /> Approve
                          </button>
                          <button
                            disabled={isBusy}
                            onClick={() => handleUpdateInterest(item._id, "rejected")}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-3 py-2 text-xs font-bold disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" /> Reject
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : activeTab === "tutors" ? (
          /* TAB 2: ASSIGN DOUBT EXPERT ROLE TO TUTORS */
          <div className="space-y-4">
            <div className="bg-white rounded-2xl p-4 border border-slate-200 flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={tutorSearch}
                  onChange={(e) => setTutorSearch(e.target.value)}
                  placeholder="Search tutors by name, email, phone, city, subject..."
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
              <select
                value={tutorRoleFilter}
                onChange={(e) => setTutorRoleFilter(e.target.value as any)}
                className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold bg-white"
              >
                <option value="all">All Tutors ({tutors.length})</option>
                <option value="doubt_expert">
                  Doubt Experts Only ({stats.doubtExpertsCount})
                </option>
                <option value="home_only">
                  Home Tutors Only ({tutors.length - stats.doubtExpertsCount})
                </option>
              </select>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-100 text-xs font-bold uppercase text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-3.5">Tutor</th>
                      <th className="px-5 py-3.5">Contact</th>
                      <th className="px-5 py-3.5">Subjects</th>
                      <th className="px-5 py-3.5">Status</th>
                      <th className="px-5 py-3.5">Assigned Roles</th>
                      <th className="px-5 py-3.5 text-right">Doubt Expert Access</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredTutors.map((t) => {
                      const isBusy = processingId === t._id;
                      return (
                        <tr key={t._id} className="hover:bg-slate-50">
                          <td className="px-5 py-4">
                            <p className="font-bold text-slate-900">{t.fullName || "N/A"}</p>
                            <p className="text-xs text-slate-500">
                              {t.qualification || "Tutor"}
                              {t.yearsOfExperience !== undefined
                                ? ` • ${t.yearsOfExperience} yrs exp`
                                : ""}
                            </p>
                          </td>
                          <td className="px-5 py-4 text-xs text-slate-600">
                            <p>{t.email}</p>
                            <p className="font-medium text-slate-800">{t.phone || "N/A"}</p>
                          </td>
                          <td className="px-5 py-4 text-xs text-slate-700 max-w-[220px]">
                            {(t.subjects || []).slice(0, 4).join(", ") || "Not specified"}
                          </td>
                          <td className="px-5 py-4">
                            <span
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase ${
                                t.status === "approved"
                                  ? "bg-emerald-100 text-emerald-700"
                                  : "bg-amber-100 text-amber-700"
                              }`}
                            >
                              {t.status || "pending"}
                            </span>
                          </td>
                          <td className="px-5 py-4">
                            <div className="flex flex-wrap gap-1.5">
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-700">
                                Home Tutor
                              </span>
                              {t.isDoubtExpert && (
                                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-cyan-100 text-cyan-800 border border-cyan-200">
                                  Doubt Expert
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-5 py-4 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                disabled={isBusy}
                                onClick={() => handleToggleTutorRole(t)}
                                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all disabled:opacity-50 ${
                                  t.isDoubtExpert
                                    ? "bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                                    : "bg-gradient-to-r from-cyan-600 to-indigo-600 text-white shadow-sm hover:shadow-md"
                                }`}
                              >
                                <UserCheck className="h-3.5 w-3.5" />
                                {t.isDoubtExpert
                                  ? "Remove Doubt Expert"
                                  : "Add to Doubt Expert"}
                              </button>
                              <Link
                                href={`/admin/users/tutors/${t._id}`}
                                className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                                title="View Tutor"
                              >
                                <Eye className="h-4 w-4" />
                              </Link>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          /* TAB 3: OTHER-COUNTRY LEADS */
          <div className="space-y-4">
            {intlLeads.length === 0 ? (
              <div className="bg-white rounded-2xl border-2 border-dashed border-slate-300 p-12 text-center">
                <Globe className="h-12 w-12 text-slate-300 mx-auto mb-3" />
                <h3 className="text-lg font-bold text-slate-800">
                  No Other-Country Leads Created Yet
                </h3>
                <p className="text-sm text-slate-500 mt-1 mb-5">
                  Create international leads (USA, UK, Canada, UAE, etc.) for Doubt Expert tutors.
                </p>
                <Link href="/admin/create-lead?type=doubt_expert">
                  <button className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-700">
                    <Plus className="h-4 w-4" />
                    Create International Lead
                  </button>
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {intlLeads.map((lead) => (
                  <div
                    key={lead._id}
                    className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-cyan-50 border border-cyan-200 px-3 py-0.5 text-xs font-bold text-cyan-900">
                        <MapPin className="h-3.5 w-3.5" />
                        {lead.location?.country || "International"}
                        {lead.location?.city ? `, ${lead.location.city}` : ""}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700 capitalize">
                        {lead.status}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-base font-extrabold text-slate-900">
                        {lead.subject} — {lead.studentClass}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Budget: {getCurrencySymbol(lead.currency)}
                        {lead.budget?.toLocaleString()}/
                        {lead.budgetType === "per_hour" ? "hr" : "mo"}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-slate-600">
                      <BookOpen className="h-3.5 w-3.5 text-indigo-500" />
                      <span className="capitalize">{lead.teachingMode}</span>
                      {lead.board && <span>• {lead.board}</span>}
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                      <Link href={`/admin/leads/${lead._id}`} className="flex-1">
                        <button className="w-full inline-flex items-center justify-center gap-1 rounded-xl bg-slate-100 hover:bg-slate-200 py-2 text-xs font-bold text-slate-700">
                          <Eye className="h-3.5 w-3.5" /> View
                        </button>
                      </Link>
                      <Link href={`/admin/leads/${lead._id}/edit`} className="flex-1">
                        <button className="w-full inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-50 hover:bg-indigo-100 py-2 text-xs font-bold text-indigo-700">
                          <Edit className="h-3.5 w-3.5" /> Edit
                        </button>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </AdminDashboardLayout>
  );
}
