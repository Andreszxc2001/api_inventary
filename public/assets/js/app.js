/**
 * ============================================================
 *  API INVENTARIO - Comportamientos del front
 * ============================================================
 *  Base: Template Name: NiceAdmin
 *  https://bootstrapmade.com/nice-admin-bootstrap-admin-html-template/
 *  Bootstrap v5.3.3 - Adaptado de assets/js/main.js de casacloset.
 *
 *  Se quitaron los inicializadores de Quill, TinyMCE, ECharts y
 *  Chart.js porque el front no los usa. ApexCharts se carga solo
 *  en las paginas que lo necesitan.
 * ============================================================
 */
window.App = (function () {
    'use strict';

    const select = (el, all = false) => {
        el = String(el || '').trim();
        if (!el) return all ? [] : null;
        return all ? Array.from(document.querySelectorAll(el)) : document.querySelector(el);
    };

    //---------------------------------------------------------//
    // El toggle del sidebar NO se conecta aqui: el header todavia
    // no existe cuando este archivo se ejecuta. layout.js lo
    // inyecta y luego llama a App.init().
    //---------------------------------------------------------//
    function init() {

    //---------------------------------------------------------//
    // Header con sombra al hacer scroll
    //---------------------------------------------------------//
    const header = select('#header');
    if (header) {
        const alScroll = function () {
            header.classList.toggle('header-scrolled', window.scrollY > 100);
        };
        window.addEventListener('load', alScroll);
        window.addEventListener('scroll', alScroll, { passive: true });
        alScroll();
    }

    //---------------------------------------------------------//
    // Boton "volver arriba"
    //---------------------------------------------------------//
    const backToTop = select('.back-to-top');
    if (backToTop) {
        const alternar = function () {
            backToTop.classList.toggle('active', window.scrollY > 100);
        };
        window.addEventListener('load', alternar);
        window.addEventListener('scroll', alternar, { passive: true });
        backToTop.addEventListener('click', function (e) {
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
        alternar();
    }

    //---------------------------------------------------------//
    // Tooltips de Bootstrap
    //---------------------------------------------------------//
    if (window.bootstrap && window.bootstrap.Tooltip) {
        select('[data-bs-toggle="tooltip"]', true).forEach(function (el) {
            new bootstrap.Tooltip(el);
        });
    }

    //---------------------------------------------------------//
    // Validacion de formularios (Bootstrap needs-validation)
    //---------------------------------------------------------//
    select('.needs-validation', true).forEach(function (form) {
        form.addEventListener('submit', function (event) {
            if (!form.checkValidity()) {
                event.preventDefault();
                event.stopPropagation();
            }
            form.classList.add('was-validated');
        });
    });

    //---------------------------------------------------------//
    // simple-datatables en tablas .datatable
    //---------------------------------------------------------//
    if (window.simpleDatatables) {
        select('.datatable', true).forEach(function (tabla) {
            // Solo si tiene estructura real, si no se rompe
            if (tabla.querySelector('thead') && tabla.querySelector('tbody')) {
                try {
                    new simpleDatatables.DataTable(tabla, {
                        perPageSelect: [5, 10, 15, ['All', -1]]
                    });
                } catch (e) {
                    console.warn('[app] simple-datatables no se pudo inicializar:', e.message);
                }
            }
        });
    }

    //---------------------------------------------------------//
    // Resize de graficos ApexCharts dentro de #main
    //---------------------------------------------------------//
    const main = select('#main');
    if (main && window.ApexCharts) {
        setTimeout(function () {
            new ResizeObserver(function () {
                select('.echart', true).forEach(function (el) {
                    const inst = ApexCharts.getChartByID ? ApexCharts.getChartByID(el.id) : null;
                    if (inst && inst.updateOptions) inst.updateOptions({}, false, false);
                });
            }).observe(main);
        }, 200);
    }
    }

    return { init: init };

})();

// Si el header ya existia cuando cargo este archivo (paginas que no
// usan layout.js), se inicializa solo.
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', App.init);
} else if (document.getElementById('header')) {
    App.init();
}
