# Our Places

A shared map for keeping your favourite memories and future date ideas. The map and place search use Google Maps; Supabase provides shared storage and secure email sign-in.

## Google Maps key (required)

1. Go to [Google Cloud Console](https://console.cloud.google.com/google/maps-apis) and create a project (a billing card is required, but personal use stays within the free monthly quota).
2. Enable **Maps JavaScript API** and **Places API (New)**.
3. In **Keys & Credentials**, create an API key. Under key restrictions, choose **Websites** and add `http://localhost:*` plus your deployed site URL, and restrict the key to the two APIs above.
4. Open the site — it asks for the key once and remembers it in that browser. Each of you pastes the same key on first visit.

## Preview locally

Run this command from the project folder, then open `http://localhost:3000` in your browser:

```bash
python3 -m http.server 3000
```

Demo data is saved only in that browser until you connect Supabase.

## Make it shared

1. Create a free project at [Supabase](https://supabase.com/dashboard).
2. In **SQL Editor**, run the complete `supabase.sql` file.
3. In **Authentication → Providers**, enable Email. In **Authentication → URL Configuration**, add your deployed website URL to **Redirect URLs**.
4. In **Project Settings → API**, copy the Project URL and publishable (or `anon`) key.
5. Open the site, choose **Set up sharing**, paste both values, then sign in using the magic link emailed to you.

### Keep the map just between you two

Before inviting your girlfriend, apply the email-restricted policies below in Supabase, replacing the two addresses:

```sql
drop policy "Signed-in members can view places" on public.places;
drop policy "Signed-in members can add places" on public.places;

create policy "Only us can view places" on public.places for select to authenticated
using ((auth.jwt() ->> 'email') in ('you@example.com', 'girlfriend@example.com'));

create policy "Only us can add places" on public.places for insert to authenticated
with check ((auth.jwt() ->> 'email') in ('you@example.com', 'girlfriend@example.com'));
```

## Publish with GitHub Pages

1. Push this repository to GitHub.
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, then select `main` and `/ (root)`.
4. GitHub gives you a public website link. Share that link with your girlfriend; she signs in with her allowed email address.
