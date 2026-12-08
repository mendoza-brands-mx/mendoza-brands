import { AdminApp } from "@/components/admin/AdminApp";

// Página estática (output: "export"): todo el CRM corre en el navegador con
// Supabase Auth + RLS. No hay datos en el HTML generado.
export default function AdminPage() {
  return <AdminApp />;
}
