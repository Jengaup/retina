"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangle, Loader2, Search } from "lucide-react";
import Link from "next/link";
import { patientSchema, type PatientInput, type PatientValues } from "@/lib/domain/schemas";
import { CONTACT_METHOD_LABELS, LANGUAGE_LABELS, PR_MUNICIPALITIES, SEX_LABELS } from "@/lib/domain/labels";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useOnline } from "@/components/connectivity";
import { formatDate } from "@/lib/utils";
import { checkDuplicates, createPatient, updatePatient, type DuplicateCandidate } from "./actions";

const FIELD_LABELS: Record<string, string> = {
  first_name: "Nombre",
  last_name: "Apellidos",
  date_of_birth: "Fecha de nacimiento",
  medical_record_number: "Número de expediente",
  sex: "Sexo registrado",
  phone: "Teléfono",
  preferred_contact_method: "Método de contacto",
  municipality: "Municipio",
  preferred_language: "Idioma",
  primary_location_id: "Clínica primaria",
  last_retinal_exam_date: "Último examen de retina",
  contact_full_name: "Persona autorizada",
  contact_relationship: "Relación",
  contact_phone: "Teléfono de contacto",
};

export function PatientForm({
  mode,
  patientId,
  defaults,
  locations,
}: {
  mode: "create" | "edit";
  patientId?: string;
  defaults?: Partial<PatientInput>;
  locations: { id: string; name: string }[];
}) {
  const router = useRouter();
  const online = useOnline();
  const [serverError, setServerError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[] | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [checking, setChecking] = useState(false);

  const form = useForm<PatientInput, unknown, PatientValues>({
    resolver: zodResolver(patientSchema),
    defaultValues: {
      preferred_contact_method: "phone",
      preferred_language: "es",
      diabetes_confirmed: true,
      needs_transport: false,
      municipality: "",
      ...defaults,
    },
  });
  const { register, handleSubmit, formState, getValues } = form;
  const err = (k: keyof PatientInput) => formState.errors[k]?.message as string | undefined;

  // Solo se aplica la respuesta de la búsqueda más reciente (las anteriores pueden llegar tarde).
  const checkSeq = useRef(0);
  const runDuplicateCheck = async () => {
    const v = getValues();
    if (!v.first_name || !v.last_name) return;
    const seq = ++checkSeq.current;
    setChecking(true);
    const res = await checkDuplicates(v, patientId);
    if (seq !== checkSeq.current) return;
    setChecking(false);
    if (res.ok) {
      setDuplicates(res.data ?? []);
      setReviewed(false);
    }
  };

  const onSubmit = handleSubmit(async () => {
    setServerError(null);
    const raw = getValues();
    if (mode === "create") {
      // Siempre se verifica con los datos actuales; el servidor vuelve a verificar si no se confirmó la revisión.
      checkSeq.current++; // invalida búsquedas en curso
      setChecking(false);
      const check = await checkDuplicates(raw);
      const found = check.ok ? (check.data ?? []) : [];
      const sameAsReviewed =
        duplicates !== null && found.length === duplicates.length && found.every((f, i) => f.patient_id === duplicates[i]?.patient_id);
      if (found.length > 0 && !(reviewed && sameAsReviewed)) {
        setDuplicates(found);
        setReviewed(false);
        setServerError("Encontramos posibles duplicados. Revíselos y confirme antes de continuar.");
        return;
      }
      const res = await createPatient(raw, found.length === 0 || reviewed);
      if (!res.ok) return setServerError(res.error);
      router.push(`/patients/${res.data!.id}`);
    } else {
      const res = await updatePatient(patientId!, raw);
      if (!res.ok) return setServerError(res.error);
      router.push(`/patients/${patientId}`);
      router.refresh();
    }
  }, (errors) => {
    // Resumen visible: algunos campos opcionales no muestran el error junto al control.
    const fields = Object.entries(errors).map(([k, e]) => `${FIELD_LABELS[k] ?? k}: ${e?.message ?? "valor no válido"}`);
    setServerError(`Revise los siguientes campos. ${fields.join(" · ")}`);
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <Card>
        <CardHeader>
          <CardTitle as="h2">Identificación</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field id="first_name" label="Nombre" error={err("first_name")} required>
            {(p) => <Input {...p} autoComplete="off" {...register("first_name", { onBlur: () => mode === "create" && runDuplicateCheck() })} />}
          </Field>
          <Field id="last_name" label="Apellidos" error={err("last_name")} required>
            {(p) => <Input {...p} autoComplete="off" {...register("last_name", { onBlur: () => mode === "create" && runDuplicateCheck() })} />}
          </Field>
          <Field id="date_of_birth" label="Fecha de nacimiento" error={err("date_of_birth")} required>
            {(p) => <Input {...p} type="date" {...register("date_of_birth", {
                  // Con selectores de fecha el campo puede no perder el foco: se busca al completar la fecha.
                  onChange: (e) => mode === "create" && /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) && runDuplicateCheck(),
                })} />}
          </Field>
          <Field id="medical_record_number" label="Número de expediente" hint="Opcional. No use el número de Seguro Social." error={err("medical_record_number")}>
            {(p) => <Input {...p} autoComplete="off" {...register("medical_record_number", { onBlur: () => mode === "create" && runDuplicateCheck() })} />}
          </Field>
          <Field id="sex" label="Sexo registrado" hint="Solo cuando sea clínicamente necesario." error={err("sex")}>
            {(p) => (
              <NativeSelect {...p} {...register("sex", { setValueAs: (v) => (v ? v : undefined) })}>
                <option value="">No indicar</option>
                {Object.entries(SEX_LABELS).map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
              </NativeSelect>
            )}
          </Field>
        </CardContent>
      </Card>

      {mode === "create" ? (
        <section aria-live="polite" aria-label="Posibles duplicados">
          {checking ? (
            <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden="true" /> Buscando posibles duplicados…</p>
          ) : duplicates && duplicates.length > 0 ? (
            <Alert tone="warning" data-testid="duplicate-warning">
              <AlertTriangle aria-hidden="true" />
              <AlertTitle>Posibles duplicados ({duplicates.length})</AlertTitle>
              <AlertDescription>
                <p>Revise si alguno es el mismo paciente. Los registros no se combinan automáticamente.</p>
                <ul className="mt-2 flex flex-col gap-2">
                  {duplicates.map((d) => (
                    <li key={d.patient_id} className="rounded-md border border-warning/30 bg-card p-2">
                      <Link href={`/patients/${d.patient_id}`} className="font-semibold text-primary underline" target="_blank">
                        {d.first_name} {d.last_name}
                      </Link>{" "}
                      · {formatDate(d.date_of_birth)} · Exp. {d.medical_record_number ?? "—"} · Tel. •••{d.phone_last4 ?? "—"} · {d.municipality}
                      <p className="text-sm">Coincidencia {d.score}%: {d.reasons.join(", ")}</p>
                    </li>
                  ))}
                </ul>
                <label className="mt-3 flex min-h-11 items-center gap-3 font-semibold">
                  <input type="checkbox" className="size-6" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />
                  Revisé las coincidencias y es un paciente diferente
                </label>
              </AlertDescription>
            </Alert>
          ) : duplicates && duplicates.length === 0 ? (
            <p className="flex items-center gap-2 text-success" data-testid="no-duplicates"><Search className="size-4" aria-hidden="true" /> No se encontraron posibles duplicados.</p>
          ) : null}
        </section>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle as="h2">Contacto</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field id="phone" label="Teléfono" error={err("phone")}>
            {(p) => <Input {...p} type="tel" inputMode="tel" autoComplete="off" {...register("phone", { onBlur: () => mode === "create" && runDuplicateCheck() })} />}
          </Field>
          <Field id="preferred_contact_method" label="Método preferido de contacto" required>
            {(p) => (
              <NativeSelect {...p} {...register("preferred_contact_method")}>
                {Object.entries(CONTACT_METHOD_LABELS).map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field id="municipality" label="Municipio" error={err("municipality")} required>
            {(p) => (
              <NativeSelect {...p} {...register("municipality")}>
                <option value="">Seleccione…</option>
                {PR_MUNICIPALITIES.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field id="preferred_language" label="Idioma preferido" required>
            {(p) => (
              <NativeSelect {...p} {...register("preferred_language")}>
                {Object.entries(LANGUAGE_LABELS).map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field id="contact_full_name" label="Persona autorizada para contacto" hint="Opcional." error={err("contact_full_name")}>
            {(p) => <Input {...p} autoComplete="off" {...register("contact_full_name")} />}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field id="contact_relationship" label="Relación">
              {(p) => <Input {...p} autoComplete="off" {...register("contact_relationship")} />}
            </Field>
            <Field id="contact_phone" label="Teléfono" error={err("contact_phone")}>
              {(p) => <Input {...p} type="tel" autoComplete="off" {...register("contact_phone")} />}
            </Field>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle as="h2">Información clínica mínima</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field id="primary_location_id" label="Clínica primaria">
            {(p) => (
              <NativeSelect {...p} {...register("primary_location_id")}>
                <option value="">Sin asignar</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field id="last_retinal_exam_date" label="Último examen de retina" hint="Si se conoce." error={err("last_retinal_exam_date")}>
            {(p) => <Input {...p} type="date" {...register("last_retinal_exam_date")} />}
          </Field>
          <label className="flex min-h-11 items-center gap-3 font-semibold">
            <input type="checkbox" className="size-6" {...register("diabetes_confirmed")} />
            Diagnóstico de diabetes confirmado
          </label>
          <label className="flex min-h-11 items-center gap-3 font-semibold">
            <input type="checkbox" className="size-6" {...register("needs_transport")} />
            Necesita asistencia de transporte
          </label>
        </CardContent>
      </Card>

      {serverError ? <Alert tone="danger">{serverError}</Alert> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="lg" disabled={formState.isSubmitting || !online}>
          {formState.isSubmitting ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {mode === "create" ? "Registrar paciente" : "Guardar cambios"}
        </Button>
        <Button type="button" variant="outline" size="lg" onClick={() => router.back()}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
