/** Script en <head>: oculta [data-reveal] antes de pintar para evitar parpadeo.
 *  Si GSAP no arranca en 3 s, vuelve a mostrar todo. */
export const motionBootScript = `(function(){try{if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&!/[?&]estatico/.test(location.search)){var d=document.documentElement;d.classList.add('js-anim');setTimeout(function(){if(!window.__motion)d.classList.remove('js-anim')},3000)}}catch(e){}})();`;
