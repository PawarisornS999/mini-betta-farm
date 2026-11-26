"use client";

import { useEffect, useState } from "react";
import { Button, Input } from "@/lib/ui";

type PaymentDetails = {
  bank: string;
  accountName: string;
  accountNumber: string;
  promptpayNumber: string;
};

export default function PaymentSettingsClient() {
  const [bank, setBank] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [promptpayNumber, setPromptpayNumber] = useState("");
  const [message, setMessage] = useState("");
  const [savedDetails, setSavedDetails] = useState<PaymentDetails | null>(null);
  const [busy, setBusy] = useState(false);
  const currentDetails = { bank, accountName, accountNumber, promptpayNumber };
  const isDirty = savedDetails !== null && (
    bank !== savedDetails.bank ||
    accountName !== savedDetails.accountName ||
    accountNumber !== savedDetails.accountNumber ||
    promptpayNumber !== savedDetails.promptpayNumber
  );
  useEffect(() => {
    void fetch("/api/admin/payment-settings")
      .then((response) => {
        if (!response.ok) throw new Error("โหลดข้อมูลไม่สำเร็จ");
        return response.json();
      })
      .then((result) => {
        const details = {
          bank: result.data?.payment_bank || "",
          accountName: result.data?.payment_account_name || "",
          accountNumber: result.data?.payment_account_number || "",
          promptpayNumber: result.data?.payment_promptpay_number || "",
        };
        setBank(details.bank);
        setAccountName(details.accountName);
        setAccountNumber(details.accountNumber);
        setPromptpayNumber(details.promptpayNumber);
        setSavedDetails(details);
      })
      .catch(() => setMessage("โหลดข้อมูลไม่สำเร็จ"));
  }, []);
  async function save() {
    if (!isDirty || busy) return;
    const details = currentDetails;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/payment-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(details),
      });
      const result = (await response.json()) as { message?: string };
      if (!response.ok) throw new Error(result.message || "บันทึกไม่สำเร็จ");
      setSavedDetails(details);
      setMessage("บันทึกข้อมูลรับเงินแล้ว");
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mx-auto max-w-xl rounded-2xl bg-white p-6 shadow-sm">
      <h2 className="text-2xl font-bold">บัญชีรับเงิน</h2>
      <p className="mt-2 text-sm text-gray-500">
        ข้อมูลนี้จะแสดงให้ลูกค้าบนหน้าออเดอร์ ค่าส่งปัจจุบัน 80 บาท
      </p>
      <div className="mt-6 space-y-4">
        <label className="block text-sm">
          ชื่อผู้รับเงิน
          <Input
            value={accountName}
            onChange={(event) => setAccountName(event.target.value)}
            className="mt-1"
          />
        </label>
        <label className="block text-sm">
          เลข PromptPay
          <Input
            value={promptpayNumber}
            onChange={(event) => setPromptpayNumber(event.target.value)}
            className="mt-1"
          />
        </label>
        <label className="block text-sm">
          ธนาคาร
          <Input
            value={bank}
            onChange={(event) => setBank(event.target.value)}
            className="mt-1"
          />
        </label>
        <label className="block text-sm">
          เลขบัญชีธนาคาร
          <Input
            value={accountNumber}
            onChange={(event) => setAccountNumber(event.target.value)}
            className="mt-1"
          />
        </label>
      </div>
      <div className="flex flex-row items-center justify-center">
        <Button
          type="button"
          variant="secondary"
          disabled={!isDirty}
          loading={busy}
          onClick={() => void save()}
          className="mt-6 w-[200px]"
        >
          บันทึก
        </Button>
      </div>
      {message && (
        <p role="status" className="mt-4 text-sm">
          {message}
        </p>
      )}
    </div>
  );
}
