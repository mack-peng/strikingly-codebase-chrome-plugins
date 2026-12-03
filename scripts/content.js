if (/^\/strikingly\/Bobcat\/merge_requests\/\d+\/?$/.test(window.location.pathname)) {
    const targetElement = document.querySelector('.mr-widget-heading > .media > .media-body');

    if (targetElement && !targetElement.querySelector('[data-strk-retry-failed]')) {
        const button = document.createElement('button');
        button.type = 'button';
        button.title = '';
        button.dataset.container = 'body';
        button.className = 'js-ci-action btn btn-blank btn-transparent ci-action-icon-container ci-action-icon-wrapper play js-icon-play';
        button.dataset.originalTitle = 'Play';
        button.setAttribute('aria-label', '重跑失败的作业');
        button.style.fontSize = '12px';

        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.classList.add('s12', 'ic-play');
        const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
        use.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', '/assets/icons-228b3b53d9a397a1ac64e40bd07152a8a225245f6e754e9ce7450c1dee53e659.svg#play');
        svg.appendChild(use);
        button.appendChild(svg);

        const div = document.createElement('div');
        div.dataset.strkRetryFailed = 'true';
        div.style.width = '22px';
        div.style.height = '22px';
        div.style.display = 'inline-flex';
        div.style.borderRadius = '50%';
        div.style.border = '1px solid #000';
        div.style.justifyContent = 'center';
        div.style.alignItems = 'center';
        div.style.paddingLeft = '3px';
        div.appendChild(button);
        targetElement.appendChild(div);

        const retriedJobs = new Set();
        button.addEventListener('click', function () {
            if (button.disabled) return;

            const stageDropdown = document.getElementById('stageDropdown');
            const dropdownList = stageDropdown?.closest('.dropdown')?.querySelector('.js-builds-dropdown-list');
            if (!dropdownList) return;

            const pathname = window.location.pathname;
            const pipelineHref = targetElement.querySelector('.pipeline-id')?.getAttribute('href');
            button.disabled = true;
            let waiting = true;
            let timeoutId;

            const finish = () => {
                if (!waiting) return;
                waiting = false;
                observer.disconnect();
                clearTimeout(timeoutId);
                button.disabled = false;
            };

            const retryFailedJobs = () => {
                if (!waiting) return;
                if (window.location.pathname !== pathname || !stageDropdown.isConnected || !dropdownList.isConnected ||
                    targetElement.querySelector('.pipeline-id')?.getAttribute('href') !== pipelineHref) {
                    finish();
                    return;
                }

                const jobs = dropdownList.querySelectorAll('.ci-job-component');
                if (!jobs.length) return;

                observer.disconnect();
                clearTimeout(timeoutId);
                try {
                    jobs.forEach((job) => {
                        if (!job.querySelector('.ci-status-icon-failed')) return;
                        const playButton = job.querySelector('button.play');
                        const jobHref = job.querySelector('.js-pipeline-graph-job-link')?.getAttribute('href');
                        if (!playButton || !jobHref || retriedJobs.has(jobHref)) return;

                        retriedJobs.add(jobHref);
                        try {
                            playButton.click();
                        } catch (error) {
                            retriedJobs.delete(jobHref);
                            throw error;
                        }
                    });
                } finally {
                    finish();
                }
            };

            const observer = new MutationObserver(retryFailedJobs);
            observer.observe(dropdownList, { childList: true, subtree: true });
            timeoutId = setTimeout(finish, 5000);

            if (stageDropdown.getAttribute('aria-expanded') !== 'true') {
                stageDropdown.click();
            }
            retryFailedJobs();
        });
    }
}
