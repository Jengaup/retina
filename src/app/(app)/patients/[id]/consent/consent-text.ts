/** Texto de consentimiento de DEMOSTRACIÓN. Debe ser revisado y aprobado por asesoría legal antes de uso real. */
export const CONSENT_TEXT = {
  es: {
    title: "Consentimiento para cernimiento de retina asistido por inteligencia artificial (versión de demostración)",
    paragraphs: [
      "Se tomarán fotografías del fondo de ambos ojos con una cámara especial. El procedimiento no causa dolor y toma pocos minutos.",
      "Las imágenes se enviarán de forma segura a un sistema de inteligencia artificial que ayuda a identificar señales de retinopatía diabética. Este es un cernimiento, no un diagnóstico.",
      "Un profesional de la salud revisará el resultado. Si es necesario, se coordinará un referido con un optómetra u oftalmólogo.",
      "Sus datos se usarán solo para su cuidado y la coordinación de su seguimiento. Solo el personal autorizado tendrá acceso.",
      "Puede negarse o retirar este consentimiento en cualquier momento sin afectar su atención médica. El retiro no borra el historial legal ya registrado.",
    ],
    reminders: "Acepto recibir recordatorios de citas por mi método de contacto preferido. Los recordatorios no incluyen resultados.",
    confirm: "La persona recibió la explicación, tuvo oportunidad de hacer preguntas y acepta el cernimiento.",
  },
  en: {
    title: "Consent for AI-assisted retinal screening (demo version)",
    paragraphs: [
      "Photographs of the back of both eyes will be taken with a special camera. It is painless and takes a few minutes.",
      "The images will be securely sent to an artificial intelligence system that helps identify signs of diabetic retinopathy. This is a screening, not a diagnosis.",
      "A health professional will review the result. If needed, a referral to an optometrist or ophthalmologist will be arranged.",
      "Your data will be used only for your care and follow-up coordination. Only authorized staff will have access.",
      "You may decline or withdraw this consent at any time without affecting your medical care. Withdrawal does not erase the legal record already made.",
    ],
    reminders: "I agree to receive appointment reminders through my preferred contact method. Reminders do not include results.",
    confirm: "The person received the explanation, had the opportunity to ask questions, and agrees to the screening.",
  },
} as const;
