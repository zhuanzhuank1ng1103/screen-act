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
.sa-check{appearance:none;-webkit-appearance:none;position:relative;width:42px;height:24px;flex:0 0 auto;margin:2px 0 0;padding:0;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;background:var(--dsw-alias-bg-layer-2);cursor:pointer;transition:background .16s ease,border-color .16s ease,box-shadow .16s ease}
.sa-check::after{content:'';position:absolute;left:2px;top:2px;width:18px;height:18px;border-radius:50%;background:var(--dsw-alias-label-secondary);box-shadow:0 1px 2px rgba(0,0,0,.24);transition:transform .16s ease,background .16s ease}
.sa-check:checked{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 26%,var(--dsw-alias-bg-layer-2));border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 55%,var(--dsw-alias-border-l2))}
.sa-check:checked::after{transform:translateX(18px);background:var(--dsw-alias-brand-primary)}
.sa-check:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary)}
.sa-check:focus-visible{outline:2px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 55%,transparent);outline-offset:2px}
.sa-check:disabled{opacity:.48;cursor:default}
.sa-select{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:4px 8px;font-size:12px;min-width:94px;flex:0 0 auto;font-family:inherit}
.sa-btn{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:5px 12px;font-size:12px;cursor:pointer;transition:border-color .12s,background .12s,transform .12s,box-shadow .12s}
.sa-btn:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-1);transform:translateY(-1px);box-shadow:0 2px 7px rgba(0,0,0,.08)}
.sa-btn:active:not(:disabled){transform:translateY(0) scale(.97)}
.sa-btn:disabled{opacity:.5;cursor:default}
.sa-btn-primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:#fff}
.sa-check-actions{display:flex;gap:10px;align-items:stretch;flex-wrap:wrap}
.sa-check-btn{flex:1 1 230px;display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:9px 14px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer;transition:transform .12s,border-color .12s,box-shadow .12s}
.sa-check-btn:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary);transform:translateY(-1px);box-shadow:0 3px 10px color-mix(in srgb,var(--dsw-alias-brand-primary) 22%,transparent)}
.sa-check-btn:disabled{opacity:.55;cursor:default}
.sa-check-btn-title{font-size:12.5px;font-weight:650;line-height:1.4;letter-spacing:.1px}
.sa-check-btn-sub{font-size:10.5px;line-height:1.45;color:var(--dsw-alias-label-secondary)}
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
.sa-swatches{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px}
.sa-swatch{font:inherit;display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 4px 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:11px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:11.5px;transition:transform .15s ease,border-color .15s ease,box-shadow .15s ease,background .15s ease}
.sa-swatch:hover:not(:disabled){transform:translateY(-1px);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary)}
.sa-swatch.active{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent)}
.sa-swatch:focus-visible{outline-color:var(--dsw-alias-brand-primary)}
.sa-swatch:disabled{opacity:.6;cursor:default}
.sa-swatch-dot{width:28px;height:28px;border-radius:50%;overflow:hidden;border:1px solid rgba(255,255,255,.5);box-shadow:inset 0 0 0 2px rgba(255,255,255,.16)}
.sa-swatch-name{line-height:1.3;text-align:center}
.sa-shapes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.sa-shape-pager{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:4px 0 8px}
.sa-pagebtn{font:inherit;width:26px;height:26px;border:1px solid var(--dsw-alias-border-l1);border-radius:50%;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:17px;line-height:1;padding:0;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:none}
.sa-pagebtn:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-brand-primary)}
.sa-pagebtn:focus-visible{outline-color:var(--dsw-alias-brand-primary)}
.sa-pagebtn:disabled{opacity:.28;cursor:default}
.sa-pageinfo{display:flex;align-items:baseline;justify-content:center;gap:8px;flex:1;min-width:0}
.sa-page-title{font-size:12.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sa-page-count{font-size:10.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap;font-variant-numeric:tabular-nums}
.sa-paw-control{display:flex;flex-direction:column;gap:8px;min-width:0;max-width:none}
.sa-paw-previews{display:inline-flex;flex-wrap:nowrap;gap:8px}
.sa-paw-preview{font:inherit;display:flex;flex-direction:row;align-items:center;justify-content:center;gap:6px;padding:5px 12px 5px 7px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.4;cursor:pointer}
.sa-paw-preview img{width:30px;height:30px;display:block;object-fit:contain}
.sa-paw-preview.active{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent);color:var(--dsw-alias-label-primary)}
.sa-paw-preview:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary)}
.sa-paw-preview:disabled{opacity:.6;cursor:default}
.sa-glow-legend{display:flex;flex-wrap:nowrap;justify-content:space-between;align-items:center;gap:4px 6px;margin:-2px 2px 8px;font-size:clamp(8px,1.35vw,10.5px);line-height:1.45;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.sa-glow-legend span{display:inline-flex;align-items:center;gap:4px;min-width:0;white-space:nowrap}
.sa-glow-legend i{display:inline-block;width:10px;height:10px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(255,255,255,.25)}
.sa-glowframe{position:relative;z-index:0;isolation:isolate}
.sa-glowframe>.sa-glow-canvas{position:absolute;left:0;top:0;width:100%;height:100%;display:block;border-radius:18px;pointer-events:none;z-index:-1;opacity:0;image-rendering:auto}
.sa-shape{font:inherit;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;padding:12px 8px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:16px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);text-align:center;cursor:pointer;transition:transform .15s ease,border-color .15s ease,box-shadow .15s ease,background .15s ease;min-width:0}
.sa-shape:hover:not(:disabled){transform:translateY(-1px);border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-1)}
.sa-shape.active{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-1);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent)}
.sa-shape:disabled{opacity:.6;cursor:default}
.sa-shape-img{width:56px;height:56px;flex:none;object-fit:contain;display:block;filter:drop-shadow(0 2px 4px color-mix(in srgb,var(--dsw-alias-label-primary) 12%,transparent))}
.sa-shape-text{display:flex;flex-direction:column;gap:1px;min-width:0;align-items:center}
.sa-shape-name{font-size:12.5px;font-weight:600;line-height:1.35;white-space:nowrap}
.sa-shape-tag{font-size:10px;line-height:1.35;color:var(--dsw-alias-label-secondary);white-space:normal;text-align:center}
@media (max-width:640px){.sa-swatches{grid-template-columns:repeat(3,minmax(0,1fr))}.sa-look-orb{width:84px;height:84px}.sa-look-orb img{width:76px;height:76px}}

.sa-fold{margin-top:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:9px 12px}
.sa-fold > summary{cursor:pointer;font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.sa-fold[open] > summary{margin-bottom:8px}


.sa-custompalette{display:flex;align-items:center;gap:10px;margin:8px 0 6px;padding:8px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-2)}
.sa-custompalette.active{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent)}
.sa-palette-btn{display:flex;align-items:center;gap:10px;flex:1;min-width:0;text-align:left;border:0;background:transparent;padding:2px 4px}
.sa-palette-art{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;flex:none;filter:drop-shadow(0 2px 2px rgba(0,0,0,.15))}
.sa-palette-text{display:flex;flex-direction:column;gap:2px;min-width:0}
.sa-palette-name{font-size:12px;font-weight:600}
.sa-palette-desc{font-size:10.5px;color:var(--dsw-alias-label-secondary)}
.sa-palette-color{width:34px;height:30px;padding:0;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:transparent;cursor:pointer}

.sa-palette-hex{width:66px;height:28px;padding:0 4px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:10.5px;font-family:ui-monospace,Consolas,monospace;text-align:center}

.sa-swatch-dot-original{background:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2032%2032%22%3E%3Cdefs%3E%3CradialGradient%20id%3D%22g%22%20cx%3D%2228%25%22%20cy%3D%2220%25%22%20r%3D%22100%25%22%3E%3Cstop%20offset%3D%220%22%20stop-color%3D%22%23D4E8C2%22%2F%3E%3Cstop%20offset%3D%220.55%22%20stop-color%3D%22%23A8C97F%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%2378A83D%22%2F%3E%3C%2FradialGradient%3E%3C%2Fdefs%3E%3Crect%20width%3D%2232%22%20height%3D%2232%22%20fill%3D%22url(%23g)%22%2F%3E%3Cpath%20d%3D%22M16%205.5C21%209.5%2024.5%2013.8%2024.5%2018.5%2024.5%2022.8%2021%2026%2016%2027%2011%2026%207.5%2022.8%207.5%2018.5%207.5%2013.8%2011%209.5%2016%205.5Z%22%20fill%3D%22%23FFF9EF%22%2F%3E%3Cpath%20d%3D%22M16%208.2V24.4%22%20stroke%3D%22%23A8C97F%22%20stroke-width%3D%221%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M16%2011.4C18.4%2012.9%2019.6%2014.4%2020%2016.3%2018.4%2015.7%2017.1%2015.1%2016%2014.2%2014.9%2015.1%2013.6%2015.7%2012%2016.3%2012.4%2014.4%2013.6%2012.9%2016%2011.4ZM16%2016.6C18.3%2017.9%2019.3%2019.3%2019.5%2021.2%2018%2020.7%2016.9%2020%2016%2019.1%2015.1%2020%2014%2020.7%2012.5%2021.2%2012.7%2019.3%2013.7%2017.9%2016%2016.6Z%22%20fill%3D%22%23D4E8C2%22%2F%3E%3C%2Fsvg%3E") center/cover no-repeat}

.sa-card>.sa-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(220px,270px);align-items:start;column-gap:20px}
.sa-card>.sa-row>.sa-text{min-width:0;max-width:46ch}
.sa-card>.sa-row>:last-child{justify-self:end;min-width:0;max-width:100%}
.sa-paw-previews{grid-template-columns:none}
.sa-paw-control{min-width:0;max-width:270px;width:auto}
 .sa-card>.sa-row>.sa-text>.sa-desc{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;overflow:hidden}
 .sa-card>.sa-row>.sa-text>.sa-desc.sa-desc-long{cursor:help}
 .sa-card>.sa-row>.sa-text>.sa-desc.sa-desc-long:hover,.sa-card>.sa-row>.sa-text>.sa-desc.sa-desc-long:focus-visible{display:block;-webkit-line-clamp:unset;line-clamp:unset;overflow:visible}
 @media (max-width:900px){.sa-card>.sa-row{grid-template-columns:minmax(0,1fr);row-gap:8px}.sa-card>.sa-row>:last-child{justify-self:start}.sa-paw-control{max-width:100%}}
@media (max-width:900px){.sa-settings{max-width:100%}}
`
