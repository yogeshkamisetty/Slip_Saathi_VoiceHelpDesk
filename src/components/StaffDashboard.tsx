import type { Lang, Ticket } from "../types";
import { formatIndianCurrency, formatTicketTime } from "../utils/format";
import { BrandLogo } from "./BrandLogo";
import { Icon } from "./Icon";

export interface StaffDashboardStats {
  slipsToday: number;
  avgSeconds: number;
  retries: number;
  staffCalls: number;
}

export interface StaffDashboardProps {
  tickets: Ticket[];
  stats: StaffDashboardStats;
  onServe: (id: string) => void;
}

const LANG_NAMES: Record<Lang, string> = {
  en: "English",
  hi: "हिन्दी (HI)",
  te: "తెలుగు (TE)",
  ta: "தமிழ் (TA)",
};

export function StaffDashboard({ tickets, stats, onServe }: StaffDashboardProps) {
  const statItems = [
    { label: "Slips today", value: String(stats.slipsToday) },
    { label: "Average time", value: `${stats.avgSeconds}s` },
    { label: "Voice retries", value: String(stats.retries) },
    { label: "Staff calls", value: String(stats.staffCalls) },
  ];

  return (
    <main className="min-h-screen bg-[#FFFBF5] p-4 text-[#111827] md:p-8">
      <div className="mx-auto max-w-[1280px]">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#E5E7EB] pb-6">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-[20px] border-2 border-[#0A3678] bg-white">
              <BrandLogo size={34} />
            </div>
            <div>
              <h1 className="text-[32px] font-bold leading-snug md:text-[40px]">Staff help desk</h1>
              <p className="text-[20px] font-semibold text-[#4B5563]">
                Counter queue and assistance requests
              </p>
            </div>
          </div>
        </header>

        <section
          aria-label="Desk statistics"
          className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          {statItems.map((item) => (
            <div key={item.label} className="rounded-[20px] border-2 border-[#E5E7EB] bg-white p-5">
              <p className="text-[20px] font-semibold text-[#4B5563]">{item.label}</p>
              <p className="mt-2 text-[36px] font-black leading-none text-[#0B3D91]">
                {item.value}
              </p>
            </div>
          ))}
        </section>

        <section aria-label="Customer tickets" className="mt-8">
          <h2 className="text-[28px] font-bold leading-snug">Ticket queue</h2>

          {tickets.length === 0 ? (
            <div className="mt-4 rounded-[20px] border-2 border-[#E5E7EB] bg-white p-8 text-center text-[22px] font-semibold text-[#4B5563]">
              No customer tickets yet.
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-[20px] border-2 border-[#E5E7EB] bg-white">
              <table className="w-full border-collapse text-left text-[20px]">
                <thead className="border-b-2 border-[#E5E7EB] bg-[#EFF6FF] text-[#0B3D91]">
                  <tr>
                    <th className="px-4 py-4 font-bold">Token</th>
                    <th className="px-4 py-4 font-bold">Type</th>
                    <th className="px-4 py-4 font-bold">Name / Request</th>
                    <th className="px-4 py-4 font-bold">Account</th>
                    <th className="px-4 py-4 font-bold">Amount</th>
                    <th className="px-4 py-4 font-bold">Language</th>
                    <th className="px-4 py-4 font-bold">Time</th>
                    <th className="px-4 py-4 font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {tickets.map((ticket) => {
                    const isServed = ticket.status === "served";
                    const typeIcon =
                      ticket.type === "deposit"
                        ? "deposit"
                        : ticket.type === "withdraw"
                          ? "withdraw"
                          : ticket.type === "fd"
                            ? "fd"
                            : ticket.type === "address"
                              ? "address"
                              : "other";

                    return (
                      <tr key={ticket.id} className="align-middle">
                        <td className="px-4 py-4 text-[26px] font-black text-[#0B3D91]">
                          {ticket.token}
                        </td>
                        <td className="px-4 py-4">
                          <span className="inline-flex items-center gap-2 font-bold capitalize text-[#111827]">
                            <Icon name={typeIcon} size={24} className="shrink-0 text-[#0B3D91]" />
                            <span>
                              {ticket.type}
                              {ticket.helpCategory ? ` (${ticket.helpCategory})` : ""}
                            </span>
                          </span>
                        </td>
                        <td className="px-4 py-4 font-semibold text-[#111827]">
                          <div>{ticket.name ?? "—"}</div>
                          {ticket.message && (
                            <div className="text-[20px] font-normal text-[#4B5563]">
                              {ticket.message}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-4 font-semibold text-[#111827]">
                          {ticket.maskedAccount ?? "—"}
                        </td>
                        <td className="px-4 py-4 font-bold text-[#111827]">
                          {ticket.amount !== undefined ? formatIndianCurrency(ticket.amount) : "—"}
                        </td>
                        <td className="px-4 py-4 font-semibold text-[#111827]">
                          {LANG_NAMES[ticket.lang]}
                        </td>
                        <td className="px-4 py-4 text-[#4B5563]">
                          {formatTicketTime(ticket.createdAt)}
                        </td>
                        <td className="px-4 py-4">
                          {isServed ? (
                            <span className="inline-flex min-h-16 items-center gap-2 rounded-[20px] border-2 border-[#15803D] bg-[#F0FDF4] px-5 py-3 font-bold text-[#15803D]">
                              <Icon name="check" size={24} />
                              <span>Served</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onServe(ticket.id)}
                              className="kiosk-focus-on-primary inline-flex min-h-16 items-center gap-2 rounded-[20px] border-2 border-[#0B3D91] bg-[#0B3D91] px-5 py-3 font-bold text-white hover:bg-[#082f70]"
                            >
                              <Icon name="check" size={24} />
                              <span>Mark served</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
