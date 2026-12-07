"use client";

import React, { useEffect, useMemo, useState } from "react";
import leadService, { StudentLead } from "@/services/leadService";
import toast from "react-hot-toast";
import {
  Globe,
  Lock,
  Send,
  CheckCircle,
  Clock,
  XCircle,
  Sparkles,
  Search,
  MapPin,
  BookOpen,
  DollarSign,
  AlertCircle,
  ArrowLeft,
  Loader,
  Award,
  MessageSquare,
} from "lucide-react";

type InterestInfo = {
  _id: string;
  status: "pending" | "shortlisted" | "approved" | "rejected";
  message?: string;
  availability?: string;
  adminNote?: string;
  createdAt?: string;
  reviewedAt?: string;
};

type DoubtExpertLead = StudentLead & {
  myInterest?: InterestInfo | null;
};

type MyInterestItem = {
  _id: string;
  leadId: StudentLead;
  status: "pending" | "shortlisted" | "approved" | "rejected";
  message?: string;
  availability?: string;
  adminNote?: string;
  createdAt: string;
  reviewedAt?: string;
};

const COUNTRY_FLAGS: Record<string, string> = {
  usa: "🇺🇸",
  "united states": "🇺🇸",
  us: "🇺🇸",
  uk: "🇬🇧",
  "united kingdom": "🇬🇧",
  canada: "🇨🇦",
  uae: "🇦🇪",
  "united arab emirates": "🇦🇪",
  singapore: "🇸🇬",
  australia: "🇦🇺",
  germany: "🇩🇪",
  "new zealand": "🇳🇿",
  qatar: "🇶🇦",
  saudi: "🇸🇦",
  "saudi arabia": "🇸🇦",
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

function getCountryFlag(country?: string) {
  if (!country) return "🌍";
  return COUNTRY_FLAGS[country.toLowerCase().trim()] || "🌍";
}

function getCurrencySymbol(currency?: string) {
  if (!currency) return "$";
  return CURRENCY_SYMBOLS[currency.toUpperCase()] || `${currency} `;
}

function getInterestBadge(status: string) {
  switch (status) {
    case "approved":
      return {
        label: "Approved by Admin",
        className: "bg-emerald-100 text-emerald-800 border-emerald-200",
        Icon: CheckCircle,
      };
    case "shortlisted":
      return {
        label: "Shortlisted",
        className: "bg-indigo-100 text-indigo-800 border-indigo-200",
        Icon: Award,
      };
    case "rejected":
      return {
        label: "Not Selected",
        className: "bg-rose-100 text-rose-800 border-rose-200",
        Icon: XCircle,
      };
    default:
      return {
        label: "Interest Sent • Pending Admin",
        className: "bg-amber-100 text-amber-800 border-amber-200",
        Icon: Clock,
      };
  }
}

interface DoubtExpertDashboardSectionProps {
  isDoubtExpert: boolean;
  tutorName?: string;
  onSwitchToHomeTutor: () => void;
}

const DoubtExpertDashboardSection: React.FC<DoubtExpertDashboardSectionProps> = ({
  isDoubtExpert,
  tutorName,
  onSwitchToHomeTutor,
}) => {
  const [leads, setLeads] = useState<DoubtExpertLead[]>([]);
  const [myInterests, setMyInterests] = useState<MyInterestItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<"leads" | "interests">("leads");
  const [countryFilter, setCountryFilter] = useState("");
  const [searchTerm, setSearchTerm] = useState("");

  // Interest modal state
  const [selectedLead, setSelectedLead] = useState<DoubtExpertLead | null>(null);
  const [interestMessage, setInterestMessage] = useState("");
  const [interestAvailability, setInterestAvailability] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const fetchDoubtExpertData = async () => {
    if (!isDoubtExpert) return;
    try {
      setLoading(true);
      const [leadsRes, interestsRes] = await Promise.all([
        leadService.getDoubtExpertLeads(),
        leadService.getMyDoubtExpertInterests(),
      ]);
      setLeads(Array.isArray(leadsRes?.data) ? leadsRes.data : []);
      setMyInterests(Array.isArray(interestsRes?.data) ? interestsRes.data : []);
    } catch (err: any) {
      console.error("Failed to fetch Doubt Expert leads", err);
      toast.error(err.response?.data?.message || "Failed to load Doubt Expert leads");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isDoubtExpert) {
      fetchDoubtExpertData();
    }
  }, [isDoubtExpert]);

  const countries = useMemo(() => {
    const set = new Set<string>();
    leads.forEach((l) => {
      if (l.location?.country) set.add(l.location.country);
    });
    return Array.from(set).sort();
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return leads.filter((lead) => {
      const matchesCountry =
        !countryFilter ||
        (lead.location?.country || "").toLowerCase() === countryFilter.toLowerCase();
      const matchesSearch =
        !q ||
        (lead.subject || "").toLowerCase().includes(q) ||
        (lead.studentClass || "").toLowerCase().includes(q) ||
        (lead.board || "").toLowerCase().includes(q) ||
        (lead.location?.country || "").toLowerCase().includes(q) ||
        (lead.location?.city || "").toLowerCase().includes(q);
      return matchesCountry && matchesSearch;
    });
  }, [leads, countryFilter, searchTerm]);

  const handleSubmitInterest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLead) return;

    try {
      setSubmitting(true);
      const res = await leadService.expressDoubtExpertInterest(selectedLead._id, {
        message: interestMessage,
        availability: interestAvailability,
      });
      toast.success(res?.message || "Interest sent to Admin Panel!");
      setSelectedLead(null);
      setInterestMessage("");
      setInterestAvailability("");
      await fetchDoubtExpertData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to submit interest");
    } finally {
      setSubmitting(false);
    }
  };

  // LOCKED STATE FOR NON-APPROVED TUTORS
  if (!isDoubtExpert) {
    return (
      <div className="rounded-3xl border-2 border-slate-200 bg-white p-8 sm:p-12 shadow-sm text-center max-w-3xl mx-auto">
        <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-100 to-indigo-50 border border-slate-200 shadow-inner">
          <Lock className="h-10 w-10 text-indigo-600" />
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3.5 py-1 text-xs font-bold text-amber-800 border border-amber-200 mb-3">
          <AlertCircle className="h-3.5 w-3.5" />
          Admin Permission Required
        </span>
        <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mb-3">
          Doubt Expert Role is Locked
        </h2>
        <p className="text-slate-600 max-w-xl mx-auto leading-relaxed mb-6">
          Hi {tutorName || "Tutor"}, only tutors approved and added by the{" "}
          <span className="font-semibold text-slate-800">Admin</span> into the{" "}
          <span className="font-semibold text-indigo-700">Doubt Expert</span> role can open
          this workspace and view international (other-country) student leads.
        </p>

        <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-left max-w-lg mx-auto mb-7 space-y-2 text-xs text-slate-600">
          <p className="font-bold text-slate-800 text-sm">How Doubt Expert access works:</p>
          <p>• Admin assigns eligible tutors to the Doubt Expert role from the Admin Panel.</p>
          <p>• Once enabled, you can browse leads from USA, UK, Canada, UAE, Singapore, Australia & more.</p>
          <p>• You can express interest directly, and Admin reviews & connects you with international students.</p>
        </div>

        <button
          onClick={onSwitchToHomeTutor}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-6 py-3 text-sm font-bold text-white shadow-md hover:shadow-lg transition-all"
        >
          <ArrowLeft className="h-4 w-4" />
          Switch to Home Tutor Dashboard
        </button>
      </div>
    );
  }

  const approvedCount = myInterests.filter(
    (i) => i.status === "approved" || i.status === "shortlisted"
  ).length;

  return (
    <div className="space-y-6">
      {/* DOUBT EXPERT BANNER */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-cyan-900 p-6 sm:p-8 text-white shadow-xl border border-indigo-800/60">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-cyan-400/20 border border-cyan-400/40 px-3 py-1 text-xs font-bold text-cyan-200 mb-3">
              <Sparkles className="h-3.5 w-3.5" />
              Admin-Verified Doubt Expert Access Active
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight flex items-center gap-2.5">
              <Globe className="h-7 w-7 text-cyan-300" />
              Global Doubt Expert Leads
            </h2>
            <p className="mt-1.5 text-sm text-indigo-100/90 max-w-2xl">
              Browse international (other-country) academic doubt & tutoring leads and send your
              interest directly to the Admin Panel.
            </p>
          </div>
          <div className="flex items-center gap-3 self-start md:self-center">
            <div className="rounded-xl bg-white/10 backdrop-blur-sm border border-white/20 px-4 py-2.5 text-center">
              <p className="text-[11px] uppercase tracking-wider text-cyan-200 font-semibold">
                Active Countries
              </p>
              <p className="text-2xl font-black">{countries.length}</p>
            </div>
          </div>
        </div>
      </div>

      {/* STATS */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white p-5 border border-slate-200 shadow-sm">
          <p className="text-xs font-semibold text-slate-500 uppercase">Other-Country Leads</p>
          <p className="mt-1 text-3xl font-extrabold text-slate-900">{leads.length}</p>
          <p className="mt-1 text-xs text-cyan-700 font-medium">Available for Doubt Experts</p>
        </div>
        <div className="rounded-2xl bg-white p-5 border border-slate-200 shadow-sm">
          <p className="text-xs font-semibold text-slate-500 uppercase">Interests Sent</p>
          <p className="mt-1 text-3xl font-extrabold text-indigo-600">{myInterests.length}</p>
          <p className="mt-1 text-xs text-slate-500">Submitted to Admin Panel</p>
        </div>
        <div className="rounded-2xl bg-white p-5 border border-slate-200 shadow-sm">
          <p className="text-xs font-semibold text-slate-500 uppercase">Shortlisted / Approved</p>
          <p className="mt-1 text-3xl font-extrabold text-emerald-600">{approvedCount}</p>
          <p className="mt-1 text-xs text-slate-500">Reviewed by Admin</p>
        </div>
      </div>

      {/* INNER TABS */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
          <button
            onClick={() => setActiveTab("leads")}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all ${
              activeTab === "leads"
                ? "bg-white text-indigo-700 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            International Leads ({leads.length})
          </button>
          <button
            onClick={() => setActiveTab("interests")}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all ${
              activeTab === "interests"
                ? "bg-white text-indigo-700 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            My Sent Interests ({myInterests.length})
          </button>
        </div>

        {activeTab === "leads" && (
          <div className="flex flex-wrap items-center gap-2.5 flex-1 sm:flex-initial justify-end">
            <div className="relative flex-1 sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search subject, country, level..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 outline-none bg-white"
              />
            </div>
            <select
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium bg-white focus:ring-2 focus:ring-cyan-500 outline-none"
            >
              <option value="">All Countries ({leads.length})</option>
              {countries.map((c) => (
                <option key={c} value={c}>
                  {getCountryFlag(c)} {c}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* CONTENT */}
      {loading ? (
        <div className="flex flex-col items-center justify-center rounded-2xl bg-white border border-slate-200 py-16">
          <Loader className="h-9 w-9 animate-spin text-cyan-600 mb-3" />
          <p className="text-sm text-slate-500 font-medium">Loading international Doubt Expert leads...</p>
        </div>
      ) : activeTab === "leads" ? (
        filteredLeads.length === 0 ? (
          <div className="rounded-2xl bg-white border-2 border-dashed border-slate-200 p-12 text-center">
            <Globe className="h-12 w-12 text-slate-300 mx-auto mb-3" />
            <h3 className="text-lg font-bold text-slate-800">No International Leads Available</h3>
            <p className="text-sm text-slate-500 mt-1">
              {leads.length === 0
                ? "New other-country Doubt Expert leads added by Admin will appear here."
                : "Try clearing your country or search filters."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {filteredLeads.map((lead) => {
              const flag = getCountryFlag(lead.location?.country);
              const sym = getCurrencySymbol(lead.currency);
              const interest = lead.myInterest;
              const badge = interest ? getInterestBadge(interest.status) : null;

              return (
                <div
                  key={lead._id}
                  className="rounded-2xl bg-white border-2 border-slate-200/90 hover:border-cyan-400 p-6 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-50 border border-cyan-200 px-3 py-1 text-xs font-bold text-cyan-900">
                        <span>{flag}</span>
                        <span>{lead.location?.country || "International"}</span>
                        {lead.location?.city ? ` • ${lead.location.city}` : ""}
                      </span>

                      {lead.urgency === "immediate" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-bold text-rose-700">
                          Urgent
                        </span>
                      )}
                    </div>

                    <h3 className="text-xl font-extrabold text-slate-900">
                      {lead.subject} — {lead.studentClass}
                    </h3>
                    {lead.board && (
                      <p className="text-xs font-semibold text-indigo-600 mt-0.5">
                        Curriculum / Board: {lead.board}
                      </p>
                    )}

                    <div className="mt-4 grid grid-cols-2 gap-3 text-xs text-slate-600 bg-slate-50 rounded-xl p-3.5 border border-slate-100">
                      <div className="flex items-center gap-2">
                        <DollarSign className="h-4 w-4 text-emerald-600 shrink-0" />
                        <span className="font-bold text-slate-900">
                          {sym}
                          {lead.budget?.toLocaleString()}/
                          {lead.budgetType === "per_hour" ? "hr" : "mo"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <BookOpen className="h-4 w-4 text-blue-600 shrink-0" />
                        <span className="capitalize font-medium">{lead.teachingMode}</span>
                      </div>
                      {lead.preferredTime && (
                        <div className="flex items-center gap-2 col-span-2">
                          <Clock className="h-4 w-4 text-amber-600 shrink-0" />
                          <span>Preferred Time: {lead.preferredTime}</span>
                        </div>
                      )}
                      {lead.location?.state && (
                        <div className="flex items-center gap-2 col-span-2">
                          <MapPin className="h-4 w-4 text-purple-600 shrink-0" />
                          <span>
                            {lead.location.city ? `${lead.location.city}, ` : ""}
                            {lead.location.state}, {lead.location.country}
                          </span>
                        </div>
                      )}
                    </div>

                    {lead.additionalRequirements && (
                      <p className="mt-3 text-xs text-slate-600 leading-relaxed bg-indigo-50/50 rounded-xl p-3 border border-indigo-100">
                        <span className="font-bold text-slate-800">Requirements: </span>
                        {lead.additionalRequirements}
                      </p>
                    )}
                  </div>

                  {/* ACTION / INTEREST STATUS */}
                  <div className="pt-3 border-t border-slate-100">
                    {interest && badge ? (
                      <div className="space-y-2">
                        <div
                          className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${badge.className}`}
                        >
                          <badge.Icon className="h-4 w-4" />
                          <span>{badge.label}</span>
                        </div>
                        {interest.adminNote && (
                          <p className="text-xs text-slate-700 bg-slate-50 rounded-lg p-2.5 border border-slate-200">
                            <span className="font-bold">Admin Note: </span>
                            {interest.adminNote}
                          </p>
                        )}
                      </div>
                    ) : lead.availability === "already_filled" ? (
                      <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-bold text-slate-600">
                        Already Filled
                      </span>
                    ) : (
                      <button
                        onClick={() => {
                          setSelectedLead(lead);
                          setInterestMessage("");
                          setInterestAvailability("");
                        }}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:shadow-md hover:from-cyan-700 hover:to-indigo-700 transition-all"
                      >
                        <Send className="h-4 w-4" />
                        Express Interest (Send to Admin)
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : myInterests.length === 0 ? (
        <div className="rounded-2xl bg-white border-2 border-dashed border-slate-200 p-12 text-center">
          <MessageSquare className="h-12 w-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-lg font-bold text-slate-800">No Interests Sent Yet</h3>
          <p className="text-sm text-slate-500 mt-1">
            Browse International Leads and click &ldquo;Express Interest&rdquo; to apply via the
            Admin Panel.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {myInterests.map((item) => {
            const lead = item.leadId;
            const badge = getInterestBadge(item.status);
            return (
              <div
                key={item._id}
                className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold text-cyan-800 bg-cyan-50 px-2.5 py-0.5 rounded-full border border-cyan-200">
                      {getCountryFlag(lead?.location?.country)}{" "}
                      {lead?.location?.country || "International"}
                    </span>
                    <h4 className="mt-2 text-base font-extrabold text-slate-900">
                      {lead?.subject || "Subject"} — {lead?.studentClass || "Class"}
                    </h4>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${badge.className}`}
                  >
                    <badge.Icon className="h-3.5 w-3.5" />
                    {badge.label}
                  </span>
                </div>

                {item.message && (
                  <p className="text-xs text-slate-600 bg-slate-50 rounded-lg p-3 border border-slate-100">
                    <span className="font-bold text-slate-700">Your Note: </span>
                    {item.message}
                  </p>
                )}

                {item.adminNote && (
                  <p className="text-xs text-indigo-900 bg-indigo-50 rounded-lg p-3 border border-indigo-100">
                    <span className="font-bold">Admin Response: </span>
                    {item.adminNote}
                  </p>
                )}

                <p className="text-[11px] text-slate-400">
                  Sent on {new Date(item.createdAt).toLocaleDateString()}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* EXPRESS INTEREST MODAL */}
      {selectedLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl border border-slate-200">
            <div className="flex items-start justify-between border-b border-slate-100 pb-4 mb-4">
              <div>
                <span className="text-xs font-bold text-cyan-700">
                  {getCountryFlag(selectedLead.location?.country)}{" "}
                  {selectedLead.location?.country || "International"} Lead
                </span>
                <h3 className="text-lg font-extrabold text-slate-900 mt-1">
                  {selectedLead.subject} — {selectedLead.studentClass}
                </h3>
              </div>
              <button
                onClick={() => setSelectedLead(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitInterest} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Your Expertise / Pitch for Admin
                </label>
                <textarea
                  rows={3}
                  value={interestMessage}
                  onChange={(e) => setInterestMessage(e.target.value)}
                  placeholder="Briefly share your experience with this curriculum/country and how you can help..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-cyan-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Preferred Timezone / Availability (Optional)
                </label>
                <input
                  type="text"
                  value={interestAvailability}
                  onChange={(e) => setInterestAvailability(e.target.value)}
                  placeholder="e.g., Weekdays 6-10 PM EST / Flexible"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-cyan-500 outline-none"
                />
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedLead(null)}
                  className="flex-1 rounded-xl border border-slate-300 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 py-2.5 text-xs font-bold text-white shadow-sm hover:shadow-md disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <Loader className="h-4 w-4 animate-spin" />
                      Sending...
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      Send Interest to Admin
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default DoubtExpertDashboardSection;
