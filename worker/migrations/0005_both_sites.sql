-- The bot covers both of Ryan's sites now: the portfolio and the business
-- site (ryanyarali.com). Everything counted so far was the portfolio.
ALTER TABLE visits ADD COLUMN site TEXT NOT NULL DEFAULT 'portfolio';
ALTER TABLE events ADD COLUMN site TEXT NOT NULL DEFAULT 'portfolio';
ALTER TABLE messages ADD COLUMN site TEXT NOT NULL DEFAULT 'portfolio';

-- A quote request can leave a phone number instead of an email (email is
-- then empty), and says what kind of business it is and what it needs.
ALTER TABLE messages ADD COLUMN phone TEXT;
ALTER TABLE messages ADD COLUMN biz TEXT;
ALTER TABLE messages ADD COLUMN need TEXT;

CREATE INDEX visits_site_day ON visits (site, day);

-- Tidy what was counted before, the way worker/visits.js now does it.
UPDATE visits SET path = '/' WHERE path = '/index.html';
UPDATE visits SET source = 'ai:ChatGPT' WHERE source IN ('utm:chatgpt.com', 'utm:chatgpt');
UPDATE visits SET source = 'social:Instagram' WHERE source IN ('utm:ig', 'utm:instagram', 'site:l.instagram.com');
UPDATE visits SET source = 'social:Facebook' WHERE source IN ('utm:fb', 'site:m.facebook.com', 'site:l.facebook.com', 'site:lm.facebook.com');
UPDATE visits SET source = 'own:business' WHERE source IN ('site:ryanyarali.com', 'site:studio.ryanyarali.com');
UPDATE visits SET source = 'direct' WHERE source IN ('internal', 'site:ryanyarali.github.io') OR source LIKE 'site:192.168.%' OR source LIKE 'site:localhost%';
UPDATE visits SET source = replace(source, '.ca', '') WHERE source IN ('credit:nooklook.ca', 'credit:doorlook.ca', 'credit:vancobab.ca');
UPDATE visits SET source = 'credit:termeh' WHERE source = 'credit:termehbc.ca';

-- Robots that pretend to be people come from the towns where the big data
-- centres are. Set aside (site 'bot'), not deleted, unless they did
-- something on the page.
UPDATE visits SET site = 'bot' WHERE country = 'US'
  AND city IN ('Boydton', 'Council Bluffs', 'Ashburn', 'Des Moines', 'Boardman', 'The Dalles', 'Quincy', 'Moncks Corner', 'Prineville', 'Forest City')
  AND vid NOT IN (SELECT vid FROM events);
