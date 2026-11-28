export function Logo({ taille = 40, className = '', clair = true }: { taille?: number; className?: string; clair?: boolean }) {
  return (
    <span className={'inline-flex items-center gap-2 font-black tracking-tight select-none ' + className} style={{ fontSize: taille * 0.8 }}>
      <img src="/icone.svg" width={taille} height={taille} alt="" draggable={false} />
      <span className={clair ? 'text-white texte-ombre' : 'text-k-violet'}>
        K<span className="text-[#ffcc1f]">A</span>p<span className="text-[#ffcc1f]">O</span>ut
      </span>
    </span>
  );
}
