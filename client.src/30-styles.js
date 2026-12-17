    const CSS = `
.sa-settings{display:flex;flex-direction:column;gap:14px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.55;padding:20px 24px 26px;max-width:880px}
.sa-hero{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap}
.sa-eyebrow{font-size:10.5px;font-weight:600;letter-spacing:.12em;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));margin-bottom:3px}
.sa-title{font-size:20px;font-weight:650;line-height:1.3;margin:0}
.sa-sub{color:var(--dsw-alias-label-secondary);font-size:12.5px;margin:5px 0 0;max-width:560px}
.sa-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.sa-chip{display:inline-flex;align-items:baseline;gap:5px;padding:4px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-1);font-size:11.5px;line-height:1.5;white-space:nowrap}
.sa-chip-k{color:var(--dsw-alias-label-secondary);font-size:10.5px}
.sa-chip b{font-weight:600;color:var(--dsw-alias-label-primary)}
.sa-toc{display:flex;flex-wrap:wrap;gap:6px;padding:1px 0}
.sa-tocbtn{font:inherit;line-height:1.5;font-size:11.5px;padding:3px 10px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;transition:background .12s,border-color .12s,color .12s,transform .12s}
.sa-tocbtn:hover{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);transform:translateY(-1px)}
.sa-card{scroll-margin-top:16px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);padding:15px 18px 14px;display:flex;flex-direction:column;gap:9px}
.sa-card-head{display:flex;align-items:flex-start;gap:10px}
.sa-index{flex:none;width:27px;height:27px;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:10.5px;font-weight:600;letter-spacing:.02em;color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);font-variant-numeric:tabular-nums}
.sa-heading{font-size:14.5px;line-height:1.3;font-weight:600;margin:0}
.sa-card-head .sa-note{margin-top:3px}
.sa-card>.sa-row{padding:6px 2px;margin:0 -2px;border-radius:8px;transition:background .12s}
.sa-card>.sa-row:hover:not(.disabled){background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 65%,transparent)}
.sa-row{display:flex;align-items:flex-start;justify-content:space-between;gap:18px;cursor:pointer}
.sa-row.disabled{cursor:default;opacity:.62}
.sa-text{display:flex;flex-direction:column;gap:2px;min-width:0}
.sa-label{font-size:13px}
.sa-desc{color:var(--dsw-alias-label-secondary);font-size:11.5px;line-height:1.55}
.sa-check{width:16px;height:16px;flex:0 0 auto;margin-top:3px;accent-color:var(--dsw-alias-brand-primary)}
.sa-select{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:4px 8px;font-size:12px;min-width:94px;flex:0 0 auto;font-family:inherit}
.sa-btn{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:5px 12px;font-size:12px;cursor:pointer;transition:border-color .12s,background .12s,transform .12s,box-shadow .12s}
.sa-btn:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-1);transform:translateY(-1px);box-shadow:0 2px 7px rgba(0,0,0,.08)}
.sa-btn:active:not(:disabled){transform:translateY(0) scale(.97)}
.sa-btn:disabled{opacity:.5;cursor:default}
.sa-btn-primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:#fff}
.sa-check-actions{display:flex;gap:10px;align-items:stretch;flex-wrap:wrap}
.sa-check-btn{flex:1 1 230px;display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:9px 14px 10px;border:1px solid #E6D8C3;border-radius:14px;background:linear-gradient(180deg,#FFFCF6,#F6EEDF);color:#4A3A2E;font:inherit;text-align:left;cursor:pointer;transition:transform .12s,border-color .12s,box-shadow .12s,filter .12s}
.sa-check-btn:hover:not(:disabled){border-color:#D7C3A6;transform:translateY(-1px);box-shadow:0 3px 10px rgba(70,45,25,.18);filter:brightness(1.02)}
.sa-check-btn:disabled{opacity:.55;cursor:default}
.sa-check-btn-title{font-size:12.5px;font-weight:650;line-height:1.4;letter-spacing:.1px}
.sa-check-btn-sub{font-size:10.5px;line-height:1.45;color:#7B6957}
.sa-diag-row{margin-top:2px}
.sa-diag-path{background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:6px 8px}
.sa-diag-code{font-size:11px;line-height:1.45;word-break:break-all;color:var(--dsw-alias-label-secondary);flex:1 1 260px}
.sa-btn-primary:hover:not(:disabled){background:var(--dsw-alias-brand-primary);filter:brightness(1.06)}
.sa-note{color:var(--dsw-alias-label-secondary);font-size:12px;margin:0}
.sa-hint{padding-top:8px;margin-top:1px;border-top:1px dashed var(--dsw-alias-border-l1)}
.sa-warn{color:var(--dsw-alias-state-warn-primary);font-size:12px;margin:0}
.sa-error{color:var(--dsw-alias-state-error-primary);font-size:12px;margin:0}
.sa-vision-help{margin-top:8px;padding:9px 11px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-2);font-size:12px}
.sa-vision-help summary{cursor:pointer;font-weight:600;color:var(--dsw-alias-label-primary)}
.sa-vision-help ol{margin:6px 0 8px 18px;padding:0;line-height:1.75;color:var(--dsw-alias-label-secondary)}
.sa-divider{height:1px;background:var(--dsw-alias-border-l1);margin:1px 0}
.sa-footer{color:var(--dsw-alias-label-secondary);font-size:11.5px;line-height:1.6;margin:0}
.sa-footer.sa-version{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font-size:10.5px}
.sa-inline{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.sa-session-select{min-width:280px;max-width:100%;flex:1 1 280px}
.sa-check-list{display:flex;flex-direction:column;gap:9px;margin-top:2px}
.sa-check-row{display:flex;gap:9px;align-items:flex-start}
.sa-dot{width:8px;height:8px;border-radius:50%;margin-top:6px;flex:0 0 auto;background:var(--dsw-alias-state-idle-primary,#8a8a8a)}
.sa-dot.ok{background:var(--dsw-alias-state-success-primary,#30a46c)}
.sa-dot.warn{background:var(--dsw-alias-state-warn-primary,#f5a524)}
.sa-dot.fail{background:var(--dsw-alias-state-error-primary,#e5484d)}
.sa-current{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:8px 11px;border-radius:10px;background:var(--dsw-alias-bg-layer-2);font-size:12px}
.sa-current-label{color:var(--dsw-alias-label-secondary);font-size:11px}
.sa-current-title{font-weight:600}
.sa-current-id{font-family:ui-monospace,Consolas,monospace;font-size:10.5px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}
.sa-pulse-dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-success-primary,#30a46c);flex:none;box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-success-primary,#30a46c) 16%,transparent)}
.sa-look-stage{display:flex;align-items:center;gap:16px;padding:12px 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:linear-gradient(135deg,color-mix(in srgb,var(--sa-palette-body) 8%,var(--dsw-alias-bg-layer-2)),var(--dsw-alias-bg-layer-2))}
.sa-look-orb{width:98px;height:98px;flex:none;border-radius:50%;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 55% 50%,color-mix(in srgb,var(--sa-palette-glow) 24%,transparent),transparent 65%)}
.sa-look-orb img{width:88px;height:88px;object-fit:contain;display:block;animation:sa-bob 3.2s ease-in-out infinite;filter:drop-shadow(0 4px 8px color-mix(in srgb,var(--sa-palette-body) 30%,transparent))}
.sa-look-stage.quiet .sa-look-orb img{animation:none}
@keyframes sa-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
.sa-look-meta{display:flex;flex-direction:column;gap:3px;min-width:0}
.sa-look-name{font-size:15px;font-weight:600}
.sa-look-desc{color:var(--dsw-alias-label-secondary);font-size:12px}
.sa-look-tag{align-self:flex-start;margin-top:4px;padding:2px 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-1);font-size:10.5px;color:var(--dsw-alias-label-secondary)}
.sa-subhead{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:2px}
.sa-subhead-title{font-size:12.5px;font-weight:600}
.sa-linkbtn{font:inherit;font-size:11px;padding:0;border:0;background:none;color:var(--dsw-alias-brand-primary);cursor:pointer}
.sa-linkbtn:hover:not(:disabled){text-decoration:underline}
.sa-linkbtn:disabled{opacity:.5;cursor:default}
.sa-swatches{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}
.sa-swatch{font:inherit;display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 4px 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:11px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:11.5px;transition:transform .15s ease,border-color .15s ease,box-shadow .15s ease,background .15s ease}
.sa-swatch:hover:not(:disabled){transform:translateY(-1px);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary)}
.sa-swatch.active{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent)}
.sa-swatch:disabled{opacity:.6;cursor:default}
.sa-swatch-dot{width:28px;height:28px;border-radius:50%;border:1px solid rgba(255,255,255,.5);box-shadow:inset 0 0 0 2px rgba(255,255,255,.16)}
.sa-swatch-name{line-height:1.3;text-align:center}
.sa-shapes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.sa-paw-control{display:flex;flex-direction:column;gap:8px;min-width:270px;max-width:300px}
.sa-paw-previews{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.sa-paw-preview{font:inherit;display:flex;flex-direction:column;align-items:center;gap:1px;padding:5px 3px 4px;border:1px solid var(--dsw-alias-border-l1);border-radius:16px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:10.5px;cursor:pointer;aspect-ratio:1/1;justify-content:center;align-items:center}
.sa-paw-preview img{width:44px;height:44px;display:block;object-fit:contain}
.sa-paw-preview.active{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent);color:var(--dsw-alias-label-primary)}
.sa-paw-preview:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary)}
.sa-paw-preview:disabled{opacity:.6;cursor:default}
.sa-glow-legend{display:flex;flex-wrap:wrap;gap:6px 12px;margin:-2px 2px 8px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.sa-glow-legend span{display:inline-flex;align-items:center;gap:5px}
.sa-glow-legend i{display:inline-block;width:10px;height:10px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(255,255,255,.25)}
@property --sa-glow-angle{syntax:'<angle>';initial-value:0deg;inherits:false}
@property --sa-glow-tint{syntax:'<color>';initial-value:#34D399;inherits:false}
.sa-glowframe{position:relative;z-index:0;isolation:isolate}
.sa-glowframe::before{content:'';position:absolute;inset:-1.5px;border-radius:16px;padding:var(--sa-glow-ring,2.5px);background:conic-gradient(from var(--sa-glow-angle),transparent 0 40%,color-mix(in srgb,var(--sa-glow-tint) 30%,transparent) 66%,var(--sa-glow-tint) 87%,color-mix(in srgb,#fff 55%,var(--sa-glow-tint)) 95%,transparent 100%);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;animation:sa-glow-cycle calc(var(--sa-glow-dur,4.5s) * 4) linear infinite;pointer-events:none;z-index:1}
.sa-glowframe::after{content:'';position:absolute;inset:-4px;border-radius:18px;padding:10px;background:conic-gradient(from var(--sa-glow-angle),transparent 0 40%,color-mix(in srgb,var(--sa-glow-tint) 30%,transparent) 66%,var(--sa-glow-tint) 87%,color-mix(in srgb,#fff 55%,var(--sa-glow-tint)) 95%,transparent 100%);filter:blur(var(--sa-glow-blur,12px));opacity:var(--sa-glow-op,.55);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;animation:sa-glow-cycle calc(var(--sa-glow-dur,4.5s) * 4) linear infinite;pointer-events:none;z-index:-1}
.sa-glowframe.still::before,.sa-glowframe.still::after{animation:none}
@keyframes sa-glow-cycle{0%{--sa-glow-angle:0deg;--sa-glow-tint:var(--sa-glow-c1)}24.9999%{--sa-glow-angle:360deg;--sa-glow-tint:var(--sa-glow-c1)}25%{--sa-glow-angle:0deg;--sa-glow-tint:var(--sa-glow-c2)}49.9999%{--sa-glow-angle:360deg;--sa-glow-tint:var(--sa-glow-c2)}50%{--sa-glow-angle:0deg;--sa-glow-tint:var(--sa-glow-c3)}74.9999%{--sa-glow-angle:360deg;--sa-glow-tint:var(--sa-glow-c3)}75%{--sa-glow-angle:0deg;--sa-glow-tint:var(--sa-glow-c4)}100%{--sa-glow-angle:360deg;--sa-glow-tint:var(--sa-glow-c4)}}
.sa-shape{font:inherit;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;padding:12px 8px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:16px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);text-align:center;cursor:pointer;transition:transform .15s ease,border-color .15s ease,box-shadow .15s ease,background .15s ease;min-width:0}
.sa-shape:hover:not(:disabled){transform:translateY(-1px);border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-1)}
.sa-shape.active{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-1);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent)}
.sa-shape:disabled{opacity:.6;cursor:default}
.sa-shape-img{width:56px;height:56px;flex:none;object-fit:contain;display:block;filter:drop-shadow(0 2px 4px color-mix(in srgb,var(--dsw-alias-label-primary) 12%,transparent))}
.sa-shape-text{display:flex;flex-direction:column;gap:1px;min-width:0;align-items:center}
.sa-shape-name{font-size:12.5px;font-weight:600;line-height:1.35;white-space:nowrap}
.sa-shape-tag{font-size:10px;line-height:1.35;color:var(--dsw-alias-label-secondary);white-space:normal;text-align:center}
@media (max-width:640px){.sa-swatches{grid-template-columns:repeat(3,minmax(0,1fr))}.sa-look-orb{width:84px;height:84px}.sa-look-orb img{width:76px;height:76px}}
`