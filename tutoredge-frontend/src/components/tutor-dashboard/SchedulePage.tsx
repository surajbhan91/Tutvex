import 'react-day-picker/src/style.css'; // Import base styles

import { format } from 'date-fns';
import { X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { DayPicker } from 'react-day-picker';
import toast from 'react-hot-toast';

import api from '@/lib/api';

import Button from '../ui/Button';

// --- Types ---
type Availability = {
  day: string;
  isAvailable: boolean;
  startTime: string;
  endTime: string;
};

// The API stores calendar dates as "YYYY-MM-DD" (no time zone). Convert to and
// from local-midnight Date objects so a date never shifts by a day.
const toDateKey = (date: Date) => format(date, 'yyyy-MM-dd');

const fromDateKey = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y || 1970, (m || 1) - 1, d || 1);
};

// --- Sub-Component for a single day's availability row ---
// Corrected type definition here
const AvailabilityRow: React.FC<{
  dayData: Availability;
  onUpdate: (day: string, data: Partial<Availability>) => void;
}> = ({ dayData, onUpdate }) => {
  return (
    <div className="rounded-lg border bg-white p-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="font-medium text-gray-800">{dayData.day}</p>
          <p
            className={`text-sm ${dayData.isAvailable ? 'text-green-600' : 'text-gray-500'}`}
          >
            {dayData.isAvailable ? 'Available' : 'Unavailable'}
          </p>
        </div>
        <input
          type="checkbox"
          checked={dayData.isAvailable}
          onChange={(e) =>
            onUpdate(dayData.day, { isAvailable: e.target.checked })
          }
          className="h-6 w-10 cursor-pointer appearance-none rounded-full bg-gray-300 transition duration-200 checked:bg-blue-600"
        />
      </div>
      {dayData.isAvailable && (
        <div className="mt-4 grid grid-cols-2 gap-4 border-t pt-4">
          <div>
            <label className="text-xs text-gray-500">Start time</label>
            <input
              type="time"
              value={dayData.startTime}
              onChange={(e) =>
                onUpdate(dayData.day, { startTime: e.target.value })
              }
              className="mt-1 w-full rounded-md border-gray-300"
            />
          </div>
          <div>
            <label className="text-xs text-gray-500">End time</label>
            <input
              type="time"
              value={dayData.endTime}
              onChange={(e) =>
                onUpdate(dayData.day, { endTime: e.target.value })
              }
              className="mt-1 w-full rounded-md border-gray-300"
            />
          </div>
        </div>
      )}
    </div>
  );
};

// --- Main Page Component ---
const SchedulePage = () => {
  const [availability, setAvailability] = useState<Availability[]>([]);
  const [selectedDay, setSelectedDay] = useState<Date | undefined>();
  const [timeOff, setTimeOff] = useState<Date[]>([]);
  const [bookings, setBookings] = useState<Date[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const applySchedule = (data: any) => {
    setAvailability(Array.isArray(data?.weekly) ? data.weekly : []);
    setTimeOff((data?.timeOff || []).map(fromDateKey));
    setBookings((data?.bookings || []).map(fromDateKey));
  };

  useEffect(() => {
    let cancelled = false;

    api
      .get('/tutor/schedule')
      .then((res) => {
        if (cancelled) return;
        applySchedule(res.data?.data);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadFailed(true);
        toast.error(err.response?.data?.message || 'Failed to load schedule');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleAvailabilityUpdate = (
    day: string,
    data: Partial<Availability>,
  ) => {
    setAvailability((prev) =>
      prev.map((d) => (d.day === day ? { ...d, ...data } : d)),
    );
    setDirty(true);
  };

  const handleSaveChanges = async () => {
    const invalid = availability.find(
      (d) => d.isAvailable && d.startTime >= d.endTime,
    );
    if (invalid) {
      toast.error(`End time must be after start time for ${invalid.day}`);
      return;
    }

    setSaving(true);
    try {
      const res = await api.put('/tutor/schedule', {
        weekly: availability,
        timeOff: timeOff.map(toDateKey),
      });
      applySchedule(res.data?.data);
      setDirty(false);
      toast.success('Schedule saved');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to save schedule');
    } finally {
      setSaving(false);
    }
  };

  const handleAddTimeOff = () => {
    if (!selectedDay) return;
    const key = toDateKey(selectedDay);
    if (timeOff.some((d) => toDateKey(d) === key)) return;
    setTimeOff(
      [...timeOff, fromDateKey(key)].sort((a, b) => a.getTime() - b.getTime()),
    );
    setDirty(true);
  };

  const handleRemoveTimeOff = (dateToRemove: Date) => {
    const key = toDateKey(dateToRemove);
    setTimeOff(timeOff.filter((d) => toDateKey(d) !== key));
    setDirty(true);
  };

  return (
    <div className="flex flex-col gap-8">
      {/* ================= SCHEDULE & AVAILABILITY HEADER ================= */}
<div className="mb-6 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 p-5 text-white shadow">
  <h1 className="text-xl font-bold">
    Schedule & Availability
  </h1>
  <p className="mt-1 text-sm text-indigo-100">
    Set your weekly teaching hours and manage specific days off
    easily.
  </p>
</div>

{/* ================= INFO / GUIDELINES ================= */}
<div className="mb-6 rounded-xl bg-white p-4 shadow-sm text-sm text-gray-700">
  <p className="mb-1 font-semibold text-gray-800">
    Scheduling Guidelines
  </p>
  <ul className="list-disc pl-5 space-y-1">
    <li>
      Define your regular teaching availability for each day of
      the week.
    </li>
    <li>
      Mark specific dates as unavailable for planned leaves or
      holidays.
    </li>
    <li>
      Students will only be able to book sessions during your
      available time slots.
    </li>
    <li>
      Keeping your schedule updated helps avoid booking
      conflicts.
    </li>
  </ul>
</div>

      <div>
        <h1 className="text-3xl font-bold text-gray-800">
          Schedule & Availability
        </h1>
        <p className="mt-1 text-gray-500">
          Set your weekly teaching hours and manage specific days off.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-1">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-gray-800">
              Recurring Availability
            </h2>
            <Button
              onClick={handleSaveChanges}
              disabled={loading || loadFailed || saving || !dirty}
            >
              {saving ? 'Saving...' : 'Save'}
            </Button>
          </div>
          {dirty && (
            <p className="text-sm text-amber-600">
              You have unsaved changes. Click Save to apply them.
            </p>
          )}
          {loading && (
            <p className="text-sm text-gray-500">Loading your schedule...</p>
          )}
          {loadFailed && (
            <p className="text-sm text-red-600">
              Could not load your schedule. Please refresh the page.
            </p>
          )}
          {availability.map((dayData) => (
            <AvailabilityRow
              key={dayData.day}
              dayData={dayData}
              onUpdate={handleAvailabilityUpdate}
            />
          ))}
        </div>

        <div className="rounded-xl border bg-white p-4 shadow-sm lg:col-span-2">
          <h2 className="mb-4 px-2 text-xl font-bold text-gray-800">
            My Calendar
          </h2>
          <DayPicker
            mode="single"
            selected={selectedDay}
            onSelect={setSelectedDay}
            modifiers={{ booked: bookings, timeOff }}
            modifiersClassNames={{
              booked: 'bg-blue-200 rounded-full',
              timeOff: 'bg-red-200 text-red-900 rounded-full',
            }}
            defaultMonth={new Date()}
          />
          <div className="mt-4 border-t px-2 pt-4">
            {selectedDay ? (
              <div>
                <p className="font-semibold text-gray-800">
                  Selected Day: {format(selectedDay, 'PPP')}
                </p>
                <Button
                  onClick={handleAddTimeOff}
                  className="mt-2"
                  disabled={loading || loadFailed}
                >
                  Add Time Off
                </Button>
              </div>
            ) : (
              <p className="text-sm text-gray-600">
                Select a date to view details or add time off.
              </p>
            )}

            {timeOff.length > 0 && (
              <div className="mt-4">
                <h3 className="font-semibold text-gray-800">
                  Scheduled Time Off
                </h3>
                <ul className="mt-2 space-y-2">
                  {timeOff.map((date) => (
                    <li
                      key={date.toString()}
                      className="flex items-center justify-between rounded-md bg-gray-50 p-2"
                    >
                      <span className="text-sm text-gray-700">
                        {format(date, 'PPP')}
                      </span>
                      <button
                        onClick={() => handleRemoveTimeOff(date)}
                        className="text-gray-400 hover:text-red-600"
                      >
                        <X size={16} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-4 border-t pt-4 text-sm text-gray-600">
              <div className="mb-1 flex items-center gap-2">
                <span className="size-4 rounded-full bg-blue-200"></span> =
                Confirmed Booking
              </div>
              <div className="flex items-center gap-2">
                <span className="size-4 rounded-full bg-red-200"></span> = Time
                Off
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SchedulePage;
