"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLang } from "@/lib/i18n";
import { usePrefs } from "@/lib/prefs";
import { TABLE_KEY, TablePicker } from "../tables";

/** All tables, live: who sits where. Tapping one opens (or starts) its order on the billing screen. */
export default function Tables() {
  const { t } = useLang();
  const router = useRouter();
  const { tables = [] } = usePrefs();
  return (
    <div className="flex-1 py-4 px-3 md:px-6 overflow-y-auto space-y-3 w-full">
      <h1 className="text-xl font-semibold">{t("navTables")}</h1>
      {!tables.length && <Link href="/settings" className="btn btn-primary inline-flex">{t("setUpTables")}</Link>}
      <TablePicker page onClose={() => {}} onPick={(o) => { sessionStorage.setItem(TABLE_KEY, JSON.stringify(o)); router.push("/"); }} />
    </div>
  );
}
