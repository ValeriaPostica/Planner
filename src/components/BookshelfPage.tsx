import { useEffect, useState, type FormEvent } from 'react';
import { ArrowUpRight, BookOpen, Check, Edit3, Plus, Trash2, X } from 'lucide-react';
import type { Book, BookStatus } from '../types';

interface BookshelfPageProps {
  books: Book[];
  date: string;
  readingLog?: BookReadingLog;
  onDateChange: (date: string) => void;
  onSave: (book: Book) => void;
  onDelete: (book: Book) => void;
  onLogPages: (bookId: string, pages: number) => void;
  notify: (message: string) => void;
}

interface BookReadingLog {
  bookId: string;
  bookTitle: string;
  pages: number;
}

interface BookForm {
  title: string;
  author: string;
  pages: string;
  status: BookStatus;
  link: string;
}

const blankForm: BookForm = { title: '', author: '', pages: '', status: 'To Read', link: '' };
const maxBookPages = 100_000;

async function findCoverPreview(link: string, title: string, author: string): Promise<string> {
  if (!link) return '';
  try {
    const url = new URL(link);
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    if (/\.(avif|gif|jpe?g|png|webp)(?:$|[?#])/i.test(link) || /\/books\/content(?:[/?]|$)/i.test(url.pathname)) {
      return link;
    }

    const isbn = link.match(/(?:isbn[/:=?-]?)(97[89]\d{10}|\d{9}[\dX])/i)?.[1];
    if (isbn) return `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg`;
    const openLibraryId = url.pathname.match(/\/books\/(OL\d+M)/i)?.[1];
    if (openLibraryId) return `https://covers.openlibrary.org/b/olid/${openLibraryId}-L.jpg`;

    const googleBookId = url.hostname.endsWith('google.com')
      ? url.searchParams.get('id')
      : null;
    const endpoint = googleBookId
      ? `https://www.googleapis.com/books/v1/volumes/${encodeURIComponent(googleBookId)}`
      : `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(`intitle:${title} inauthor:${author}`)}&maxResults=1`;
    const response = await fetch(endpoint);
    if (!response.ok) return '';
    const result = await response.json() as {
      items?: Array<{ volumeInfo?: { imageLinks?: { thumbnail?: string; smallThumbnail?: string } } }>;
      volumeInfo?: { imageLinks?: { thumbnail?: string; smallThumbnail?: string } };
    };
    const image = (result.volumeInfo ?? result.items?.[0]?.volumeInfo)?.imageLinks?.thumbnail
      ?? (result.volumeInfo ?? result.items?.[0]?.volumeInfo)?.imageLinks?.smallThumbnail;
    return image?.replace(/^http:/, 'https:') ?? '';
  } catch {
    return '';
  }
}

function BookCover({ book }: { book: Book }) {
  const [failed, setFailed] = useState(!book.coverUrl);
  const coverTone = book.title.charCodeAt(0) % 2 ? 'warm' : 'cool';
  return <div className={`bookshelf-cover ${failed ? `generated-cover ${coverTone}` : 'image-cover'}`}>
    {book.coverUrl && !failed
      ? <img src={book.coverUrl} alt={`Cover of ${book.title}`} loading="lazy" onError={() => setFailed(true)} />
      : <div className="generated-cover-text"><BookOpen size={22} /><strong>{book.title}</strong><span>{book.author}</span></div>}
  </div>;
}

export default function BookshelfPage({ books, date, readingLog, onDateChange, onSave, onDelete, onLogPages, notify }: BookshelfPageProps) {
  const [filter, setFilter] = useState<'All' | BookStatus>('All');
  const [form, setForm] = useState<BookForm>(blankForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pageDrafts, setPageDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    setPageDrafts(readingLog ? { [readingLog.bookId]: String(readingLog.pages) } : {});
  }, [date, readingLog?.bookId, readingLog?.pages]);

  const beginEdit = (book: Book) => {
    setEditingId(book.id);
    setForm({ title: book.title, author: book.author, pages: String(book.pages), status: book.status, link: book.link ?? '' });
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const resetForm = () => {
    setForm(blankForm);
    setEditingId(null);
    setFormOpen(false);
  };

  const saveBook = async (event: FormEvent) => {
    event.preventDefault();
    const title = form.title.trim();
    const author = form.author.trim();
    const pages = Number(form.pages);
    const link = form.link.trim();
    if (!title || title.length > 160 || author.length > 120 || !Number.isInteger(pages) || pages < 1 || pages > maxBookPages) {
      notify('Enter a title, an author up to 120 characters, and 1–100,000 total pages.');
      return;
    }
    if (link) {
      try {
        const url = new URL(link);
        if (!['http:', 'https:'].includes(url.protocol)) throw new Error();
      } catch {
        notify('Enter a valid http or https book or cover link.');
        return;
      }
    }
    const existing = books.find(book => book.id === editingId);
    if (existing && pages < existing.pagesRead) {
      notify(`Total pages cannot be less than the ${existing.pagesRead} pages already logged.`);
      return;
    }
    setSaving(true);
    const coverUrl = await findCoverPreview(link, title, author);
    onSave({
      id: existing?.id ?? crypto.randomUUID(),
      title,
      author,
      pages,
      pagesRead: existing?.pagesRead ?? 0,
      status: existing?.pagesRead && existing.pagesRead >= pages ? 'Finished' : form.status,
      rating: existing?.rating ?? 0,
      link,
      coverUrl,
    });
    notify(existing ? 'Book updated' : 'Book added');
    resetForm();
    setSaving(false);
  };

  const submitPageLog = (event: FormEvent, book: Book) => {
    event.preventDefault();
    const pages = Number(pageDrafts[book.id]);
    if (!Number.isInteger(pages) || pages < 0 || pages > maxBookPages) {
      notify('Enter a whole number of pages from 0 to 100,000.');
      return;
    }
    onLogPages(book.id, pages);
  };

  const visibleBooks = books.filter(book => filter === 'All' || book.status === filter);
  return <section className="bookshelf-page">
    <div className="page-heading other-heading bookshelf-heading">
      <div className="eyebrow"><span className="eyebrow-dot amber" /> STORIES YOU'RE KEEPING</div>
      <div className="bookshelf-heading-row"><div><h1>Your bookshelf<span className="heading-period">.</span></h1><p className="subheading">A little space for the books you're carrying with you.</p></div><label className="date-label">READING DATE <input type="date" value={date} onChange={event => { if (event.target.value) onDateChange(event.target.value); }} /></label></div>
    </div>

    <details className="card book-form-card" open={formOpen} onToggle={event => setFormOpen(event.currentTarget.open)}>
      <summary><span className="book-form-summary-icon"><Plus size={16} /></span><span>{editingId ? 'Edit book details' : 'Add a book to the shelf'}</span><span className="form-summary-end">{editingId ? <Edit3 size={15} /> : <BookOpen size={16} />}</span></summary>
      <form className="book-details-form" onSubmit={saveBook}>
        <label>Title<input required maxLength={160} value={form.title} onChange={event => setForm(current => ({ ...current, title: event.target.value }))} placeholder="Book title" /></label>
        <label>Author<input maxLength={120} value={form.author} onChange={event => setForm(current => ({ ...current, author: event.target.value }))} placeholder="Author name" /></label>
        <label>Total pages<input type="number" min="1" max={maxBookPages} step="1" required value={form.pages} onChange={event => setForm(current => ({ ...current, pages: event.target.value }))} placeholder="e.g. 320" /></label>
        <label>Status<select value={form.status} onChange={event => setForm(current => ({ ...current, status: event.target.value as BookStatus }))}><option>To Read</option><option>Reading</option><option>Finished</option></select></label>
        <label className="book-link-field">Cover image or book link<input type="url" maxLength={2048} value={form.link} onChange={event => setForm(current => ({ ...current, link: event.target.value }))} placeholder="Image URL, Open Library, Google Books, Goodreads…" /><small>Cover previews are looked up when available; a generated cover is used otherwise.</small></label>
        <div className="book-form-actions"><button className="button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : editingId ? <><Check size={14} /> Save changes</> : <><Plus size={14} /> Add to shelf</>}</button>{editingId && <button className="button-secondary" type="button" onClick={resetForm}><X size={14} /> Cancel edit</button>}</div>
      </form>
    </details>

    <div className="bookshelf-toolbar">
      <div className="book-filters">{(['All', 'To Read', 'Reading', 'Finished'] as const).map(item => <button key={item} className={filter === item ? 'selected' : ''} onClick={() => setFilter(item)}>{item}<span>{item === 'All' ? books.length : books.filter(book => book.status === item).length}</span></button>)}</div>
      <span className="soft-badge">PAGES READ ARE SAVED BY DATE</span>
    </div>
    {visibleBooks.length
      ? <div className="bookshelf-grid">{visibleBooks.map(book => {
        const progress = book.pages ? Math.min(100, Math.round(book.pagesRead / book.pages * 100)) : 0;
        return <article className="bookshelf-book" key={book.id}>
          <div className="bookshelf-book-top"><span className={`book-status ${book.status === 'Finished' ? 'finished' : ''}`}>{book.status}</span><div className="bookshelf-actions"><button aria-label={`Edit ${book.title}`} title="Edit book" onClick={() => beginEdit(book)}><Edit3 size={14} /></button><button aria-label={`Remove ${book.title}`} title="Remove book" onClick={() => onDelete(book)}><Trash2 size={14} /></button></div></div>
          <BookCover key={book.coverUrl ?? 'generated'} book={book} />
          <div className="bookshelf-book-info">
            <div className="bookshelf-book-title">{book.title}</div>
            <div className="bookshelf-book-author">{book.author || 'Author not set'}</div>
            <div className="book-read-meta"><span>{book.pagesRead} / {book.pages} pages</span><strong>{progress}%</strong></div>
            <div className="progress-track book-read-progress"><span style={{ width: `${progress}%` }} /></div>
            {book.link && <a className="book-source-link" href={book.link} target="_blank" rel="noreferrer">Book link <ArrowUpRight size={12} /></a>}
            <form className="book-page-log" onSubmit={event => submitPageLog(event, book)}>
              <label htmlFor={`book-pages-${book.id}`}>{readingLog?.bookId === book.id ? `${date} pages` : 'Pages read today'}</label>
              <div><input id={`book-pages-${book.id}`} type="number" min="0" max={maxBookPages} step="1" value={pageDrafts[book.id] ?? ''} onChange={event => setPageDrafts(current => ({ ...current, [book.id]: event.target.value }))} placeholder="0" /><button className="button-secondary" type="submit">Save</button></div>
            </form>
          </div>
        </article>;
      })}</div>
      : <div className="card bookshelf-empty"><BookOpen size={29} /><h2>{books.length ? 'No books in this section' : 'A shelf with room to grow'}</h2><p>{books.length ? 'Choose another filter to see the rest of your books.' : 'Add a book above to start your reading collection.'}</p></div>}
  </section>;
}
