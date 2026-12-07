import { AdminFlowNav } from "@/components/admin-flow-nav";

import prisma from "@/lib/prisma";
import FormPengaturanPembayaran from "./_components/form-pengaturan-pembayaran";
import { DEFAULT_PAYMENT_SETTING } from "./_lib/schema";

export default async function PembayaranPage() {
  const paymentSetting = await prisma.paymentSetting.findUnique({
    where: { id_setting: DEFAULT_PAYMENT_SETTING.id_setting },
  });

  const defaultValues = paymentSetting
    ? {
        id_setting: paymentSetting.id_setting,
        nama_bank: paymentSetting.nama_bank,
        nomor_rekening: paymentSetting.nomor_rekening,
        nama_pemilik_rekening: paymentSetting.nama_pemilik_rekening,
        instruksi_pembayaran: paymentSetting.instruksi_pembayaran,
      }
    : DEFAULT_PAYMENT_SETTING;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-950 sm:text-3xl">Pembayaran</h1>
      <AdminFlowNav group="payments" current="/pembayaran" />
      <header>
        <h2 className="text-lg font-bold">Rekening transfer manual</h2>
        <p className="mt-1 text-sm text-slate-600">Tamu melihat rekening ini saat memilih transfer manual di aplikasi.</p>
      </header>
      <FormPengaturanPembayaran defaultValues={defaultValues} />
    </div>
  );
}
