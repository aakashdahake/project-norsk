FROM nginx:alpine

# Cloud platforms inject their own PORT; default to 80 so `docker run -p 8080:80`
# keeps working locally. The nginx entrypoint renders templates/ at startup.
ENV PORT=80

COPY templates/default.conf.template /etc/nginx/templates/default.conf.template
COPY . /usr/share/nginx/html/

EXPOSE 80
