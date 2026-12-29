FROM ruby:latest AS builder
WORKDIR /app
RUN gem install bundler
# Gems are installed before the site is copied, so content-only changes (e.g. from
# the Telegram bot) reuse the cached gem layer and rebuild much faster.
COPY Gemfile* /app/
RUN bundle install
COPY . /app
RUN bundle exec jekyll build -d /site && chmod -R 755 /site

# "site" (target release): a one-shot job that copies this build into the shared "site"
# volume and switches the live website to it atomically. The bot runs it after each change:
#   docker compose build site && docker compose run --rm site
FROM nginx:alpine AS release
COPY --from=builder /site /new
COPY release-site.sh /usr/local/bin/release-site
ENTRYPOINT ["sh", "/usr/local/bin/release-site"]

# "web" (target web): nginx serving whichever release is current. It is not restarted when
# the content changes, so the website stays up during rebuilds.
#RUN mkdir -p /etc/wildcerts
#COPY certs/wildcard_unitar_my.cer /etc/wildcerts/wildcard_unitar_my.cer;
#COPY certs/wildcard_unitar_my.key /etc/wildcerts/wildcard_unitar_my.key;
FROM nginx:alpine AS web
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
