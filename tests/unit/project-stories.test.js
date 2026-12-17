import test from 'node:test';
import assert from 'node:assert/strict';
import {
  caseStudies,
  getCaseStudyByRepo,
  getProjectEvidenceLinks,
} from '../../src/js/modules/case-studies-data.js';

test('each featured repository has one project story and working evidence paths', () => {
  const repos = [
    'Gravity-SaaS-Agent',
    'ai-ml-portfolio',
    'mangeshs-merge-guide',
    'agent-console',
    'Stanford-CS336',
    'AssistMe-VirtualAssistant',
    'Hindai',
    'repair-proof',
    'VoteDine',
    'mangeshraut712.github.io',
  ];
  assert.equal(new Set(caseStudies.map(s => s.slug)).size, caseStudies.length);
  for (const name of repos) {
    const study = getCaseStudyByRepo(name);
    assert.equal(study?.repoUrl, 'https://github.com/mangeshraut712/' + name);
    const links = getProjectEvidenceLinks({ name, homepage: study.repoUrl });
    assert.equal(links.story, 'case-studies/' + study.slug + '.html');
    if (study.sourceUrl) {
      assert.ok(study.sourceUrl.startsWith(study.repoUrl + '/'));
      assert.equal(links.architecture, links.story + '#architecture');
      assert.notEqual(links.demo, study.repoUrl);
    }
  }
});
