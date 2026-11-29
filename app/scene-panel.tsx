'use client';

import Image from 'next/image';
import { ArrowLeft, ArrowRight, ArrowUpRight } from 'lucide-react';
import { artwork, email, experience, github, linkedin, projects, skillGroups } from './content';
import type { SceneObjectId } from './scene-data';
import { mediaPath } from './media';

type ScenePanelProps = {
  objectId: SceneObjectId;
  projectIndex: number;
  artworkIndex: number;
  onProjectChange: (index: number) => void;
  onArtworkChange: (index: number) => void;
};

function AboutPanel() {
  return (
    <div className="panel-layout panel-layout--about">
      <div className="about-note panel-paper">
        <p className="eyebrow">A note from the desk</p>
        <h3>Curious by nature.</h3>
        <p>I’m Francis Jeeves Julayco, a Computer Science graduate interested in how software feels to use. My background spans building web interfaces, troubleshooting production systems, and making art for games.</p>
      </div>
      <div className="experience-note">
        <p className="eyebrow">Where I’ve been</p>
        <h3>Experience</h3>
        <div className="experience-entries">
          {experience.map(({ role, company, date, summary }, index) => (
            <article className="experience-entry" key={role}>
              <span className="entry-number">0{index + 1}</span>
              <div>
                <div className="entry-heading"><h4>{role}</h4>{date && <span>{date}</span>}</div>
                <p className="entry-company">{company}</p>
                <p className="entry-summary">{summary}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}

function ProjectsPanel({ selected, onSelect }: { selected: number; onSelect: (index: number) => void }) {
  const project = projects[selected] ?? projects[0];
  return (
    <div className="project-room">
      <div className="project-tabs" aria-label="Choose a project">
        {projects.map(({ name }, index) => (
          <button className="project-tab" type="button" key={name} aria-pressed={selected === index} onClick={() => onSelect(index)}>
            <span>0{index + 1}</span>{name}
          </button>
        ))}
      </div>
      <article className="project-detail" aria-live="polite">
        <div className="project-detail__image">
          <Image src={mediaPath(`${project.image}.webp`)} alt={project.alt} fill sizes="(max-width: 720px) 90vw, 52vw" loading="lazy" />
          <span className="image-caption">{project.type}</span>
        </div>
        <div className="project-detail__copy">
          <p className="eyebrow">{project.type}</p>
          <h3>{project.name}</h3>
          <p>{project.description}</p>
          <ul className="tool-list" aria-label={`Tools used for ${project.name}`}>
            {project.tools.map((tool: string) => <li key={tool}>{tool}</li>)}
          </ul>
        </div>
      </article>
    </div>
  );
}

function PinturaPanel() {
  const game = projects.find(({ name }) => name === 'Pintura') ?? projects[0];
  return (
    <div className="arcade-room">
      <div className="arcade-copy">
        <p className="eyebrow">Thesis game / Godot</p>
        <h3>Pintura</h3>
        <p>{game.description}</p>
        <ul className="tool-list" aria-label="Pintura tools">
          {game.tools.map((tool: string) => <li key={tool}>{tool}</li>)}
        </ul>
      </div>
      <div className="arcade-screen" id="pintura-video">
        <video controls playsInline preload="none" poster={mediaPath('carrent.webp')} aria-label="Pintura game teaser">
          <source src={mediaPath('pintura-teaser.mp4')} type="video/mp4" />
          <a href={mediaPath('pintura-teaser.mp4')}>Download the Pintura teaser</a>
        </video>
        <span className="screen-caption">A small world inspired by Filipino folklore</span>
      </div>
    </div>
  );
}

function ArtworkPanel({ selected, onSelect }: { selected: number; onSelect: (index: number) => void }) {
  const piece = artwork[selected] ?? artwork[0];
  const previous = () => onSelect((selected - 1 + artwork.length) % artwork.length);
  const next = () => onSelect((selected + 1) % artwork.length);
  return (
    <div className="artwork-room" aria-live="polite">
      <div className="artwork-preview">
        <Image src={mediaPath(`${piece.image}.webp`)}
          alt={`${piece.label}, digital artwork by Francis Jeeves Julayco`}
          width={1100} height={760} sizes="(max-width: 760px) 90vw, 60vw" loading="lazy" />
      </div>
      <div className="artwork-caption">
        <div><p className="eyebrow">{piece.tool}</p><h3>{piece.label}</h3><p>{String(selected + 1).padStart(2, '0')} <span>/</span> {String(artwork.length).padStart(2, '0')}</p></div>
        <div className="artwork-controls">
          <button type="button" aria-label="Previous artwork" onClick={previous}><ArrowLeft size={18} aria-hidden="true" /></button>
          <button type="button" aria-label="Next artwork" onClick={next}><ArrowRight size={18} aria-hidden="true" /></button>
        </div>
      </div>
      <div className="artwork-index" aria-label="Choose artwork">
        {artwork.map(({ label }, index) => <button type="button" key={label} aria-label={`Show ${label}`} aria-current={selected === index ? 'true' : undefined} onClick={() => onSelect(index)} />)}
      </div>
    </div>
  );
}

function ResumePanel() {
  const pdf = mediaPath('francis-jeeves-julayco-resume.pdf');
  return (
    <div className="resume-viewer">
      <a className="panel-link" href={pdf} target="_blank" rel="noreferrer">
        Open résumé PDF <ArrowUpRight size={15} aria-hidden="true" />
      </a>
      {[1, 2].map(page => (
        <Image key={page} src={mediaPath(`resume-page-${page}.webp`)}
          alt={`Page ${page} of Francis Jeeves Julayco’s résumé. The full document is available from the PDF link above.`}
          width={1191} height={1685} sizes="(max-width: 760px) 87vw, 690px" />
      ))}
    </div>
  );
}

function SkillsPanel() {
  return (
    <div className="skills-room">
      <div className="skills-intro panel-paper">
        <p className="eyebrow">A little bit of everything</p>
        <h3>Tools of the trade.</h3>
        <p>Different tools for making useful things and small, strange worlds.</p>
      </div>
      <div className="skills-lists">
        {skillGroups.map(({ label, items }, index) => (
          <section className="skill-group" key={label} aria-labelledby={`skill-group-${index}`}>
            <span>0{index + 1}</span><h4 id={`skill-group-${index}`}>{label}</h4>
            <ul>{items.map((item: string) => <li key={item}>{item}</li>)}</ul>
          </section>
        ))}
      </div>
    </div>
  );
}

function ContactPanel() {
  return (
    <div className="contact-letter">
      <div className="letter-stamp" aria-hidden="true">FJ</div>
      <div>
        <p className="eyebrow">A line from the studio</p>
        <h3>Have something in mind?</h3>
        <p>Reach out about web development, game design, or creative work.</p>
        <a className="contact-email" href={`mailto:${email}`}>{email} <ArrowUpRight size={17} aria-hidden="true" /></a>
        <div className="contact-socials">
          <a href={github} target="_blank" rel="noreferrer">GitHub <ArrowUpRight size={14} aria-hidden="true" /></a>
          <a href={linkedin} target="_blank" rel="noreferrer">LinkedIn <ArrowUpRight size={14} aria-hidden="true" /></a>
        </div>
      </div>
    </div>
  );
}

export default function ScenePanel({ objectId, projectIndex, artworkIndex, onProjectChange, onArtworkChange }: ScenePanelProps) {
  switch (objectId) {
    case 'about': return <AboutPanel />;
    case 'projects': return <ProjectsPanel selected={projectIndex} onSelect={onProjectChange} />;
    case 'pintura': return <PinturaPanel />;
    case 'artwork': return <ArtworkPanel selected={artworkIndex} onSelect={onArtworkChange} />;
    case 'skills': return <SkillsPanel />;
    case 'resume': return <ResumePanel />;
    case 'contact': return <ContactPanel />;
    default: return null;
  }
}
