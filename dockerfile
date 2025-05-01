FROM ruby:latest AS builder
WORKDIR /app
COPY . /app
RUN gem install bundler
RUN bundle install
RUN bundle exec jekyll build -d /site

FROM nginx:alpine
#RUN mkdir -p /etc/wildcerts
#COPY certs/wildcard_unitar_my.cer /etc/wildcerts/wildcard_unitar_my.cer;
#COPY certs/wildcard_unitar_my.key /etc/wildcerts/wildcard_unitar_my.key;
COPY --from=builder /site /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
