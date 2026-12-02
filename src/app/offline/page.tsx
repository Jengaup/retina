export default function OfflinePage() {
  return (
    <main id="contenido" className="mx-auto max-w-lg px-4 py-16">
      <h1 className="text-2xl font-bold">Sin conexión</h1>
      <p className="mt-2">
        No hay conexión con el servidor. Por seguridad, RetinaRural PR no guarda información de pacientes ni imágenes en el dispositivo.
        Cuando vuelva la conexión, recargue la página para continuar. Los estudios en borrador quedan guardados en el servidor.
      </p>
    </main>
  );
}
