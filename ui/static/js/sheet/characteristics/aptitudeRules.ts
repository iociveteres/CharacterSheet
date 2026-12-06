export function normalizeAptitude(aptitude: string): string {
    const key = aptitude.trim().toLowerCase();
    // Older sheets and Core talent entries use Psi for Psykana.
    return key === "psi" ? "psy" : key;
}
